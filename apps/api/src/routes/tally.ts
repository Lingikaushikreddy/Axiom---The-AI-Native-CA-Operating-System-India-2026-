/**
 * Tally Integration API Routes
 *
 * Endpoints for connecting to Tally Prime via XML-over-HTTP.
 * The CA's Tally runs on their local machine (localhost:9000).
 * These endpoints provide:
 *   - Connection testing (ping)
 *   - Full data sync (ledgers, vouchers, GST, outstandings)
 *   - Company info retrieval
 */

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';

// ─── Schemas ──────────────────────────────────────────────────────────────────

const tallyConnectionSchema = z.object({
  host: z.string().default('localhost'),
  port: z.number().int().min(1).max(65535).default(9000),
  companyName: z.string().min(1),
  timeoutMs: z.number().int().min(1000).max(60000).default(10000),
});

const tallySyncSchema = z.object({
  clientId: z.string().uuid(),
  connectionConfig: tallyConnectionSchema,
  syncTypes: z.array(z.enum([
    'COMPANY_INFO', 'LEDGER_LIST', 'VOUCHER_LIST',
    'STOCK_ITEMS', 'OUTSTANDING', 'GST_SUMMARY', 'TRIAL_BALANCE',
  ])).default(['COMPANY_INFO', 'LEDGER_LIST', 'VOUCHER_LIST']),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

// ─── Routes ───────────────────────────────────────────────────────────────────

export default async function tallyRoutes(server: FastifyInstance) {

  // ── Ping Tally ────────────────────────────────────────────────────────────
  server.post('/tally/ping', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const body = tallyConnectionSchema.parse(request.body);

      // Build ping request
      const xmlPayload = `<ENVELOPE>
        <HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>
        <BODY><EXPORTDATA><REQUESTDESC>
          <REPORTNAME>List of Companies</REPORTNAME>
        </REQUESTDESC></EXPORTDATA></BODY>
      </ENVELOPE>`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), body.timeoutMs);

      try {
        const response = await fetch(`http://${body.host}:${body.port}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/xml' },
          body: xmlPayload,
          signal: controller.signal,
        });

        clearTimeout(timeout);
        const xml = await response.text();
        const isConnected = xml.includes('ENVELOPE') || xml.includes('COMPANY');

        return reply.send({
          success: true,
          data: {
            connected: isConnected,
            host: body.host,
            port: body.port,
            tallyRunning: response.ok,
            responseLength: xml.length,
          },
        });
      } catch (fetchErr: unknown) {
        clearTimeout(timeout);
        const msg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
        return reply.send({
          success: true,
          data: {
            connected: false,
            host: body.host,
            port: body.port,
            tallyRunning: false,
            error: msg.includes('AbortError')
              ? `Connection timed out. Ensure Tally is running at ${body.host}:${body.port}`
              : `Cannot reach Tally at ${body.host}:${body.port}. ${msg}`,
          },
        });
      }
    } catch (err) {
      request.log.error(err, 'Tally ping failed');
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid connection config' },
      });
    }
  });

  // ── Full Sync ─────────────────────────────────────────────────────────────
  server.post('/tally/sync', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const body = tallySyncSchema.parse(request.body);
      const decoded = await request.jwtVerify<{ sub: string; firmId: string }>();

      // Verify client belongs to firm
      const client = await prisma.client.findFirst({
        where: { id: body.clientId, firm_id: decoded.firmId },
      });

      if (!client) {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Client not found' },
        });
      }

      const startTime = Date.now();
      const config = body.connectionConfig;
      const results: Record<string, unknown> = {};
      const errors: string[] = [];
      const counts = { ledgers: 0, vouchers: 0, stockItems: 0, outstandings: 0 };

      for (const syncType of body.syncTypes) {
        try {
          const xmlPayload = buildSyncXml(syncType, config.companyName, body.dateFrom, body.dateTo);
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

          const response = await fetch(`http://${config.host}:${config.port}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/xml' },
            body: xmlPayload,
            signal: controller.signal,
          });

          clearTimeout(timeout);
          const xml = await response.text();

          // Basic counting from XML response
          switch (syncType) {
            case 'COMPANY_INFO':
              results['companyInfo'] = { raw: xml.substring(0, 2000) };
              break;
            case 'LEDGER_LIST':
              counts.ledgers = (xml.match(/<LEDGER/gi) || []).length;
              results['ledgers'] = { count: counts.ledgers };
              break;
            case 'VOUCHER_LIST':
              counts.vouchers = (xml.match(/<VOUCHER/gi) || []).length;
              results['vouchers'] = { count: counts.vouchers };
              break;
            case 'STOCK_ITEMS':
              counts.stockItems = (xml.match(/<STOCKITEM/gi) || []).length;
              results['stockItems'] = { count: counts.stockItems };
              break;
            case 'OUTSTANDING':
              counts.outstandings = (xml.match(/<BILL/gi) || []).length;
              results['outstandings'] = { count: counts.outstandings };
              break;
            case 'GST_SUMMARY':
              results['gstSummary'] = { raw: xml.substring(0, 2000) };
              break;
            case 'TRIAL_BALANCE':
              results['trialBalance'] = { entries: (xml.match(/<LEDGER/gi) || []).length };
              break;
          }
        } catch (syncErr: unknown) {
          const msg = syncErr instanceof Error ? syncErr.message : String(syncErr);
          errors.push(`${syncType}: ${msg}`);
        }
      }

      // Log sync to audit trail
      try {
        const decoded2 = await request.jwtVerify<{ sub: string }>();
        await prisma.auditTrailEntry.create({
          data: {
            document_id: body.clientId,
            document_type: 'TALLY_SYNC',
            action: errors.length === 0 ? 'COMPLETED' : 'FLAGGED',
            actor_id: decoded2.sub,
            metadata: {
              companyName: config.companyName,
              syncTypes: body.syncTypes,
              counts,
              errorCount: errors.length,
            },
          },
        });
      } catch {
        // Audit logging is best-effort
      }

      return reply.send({
        success: true,
        data: {
          status: errors.length === 0 ? 'SYNCED' : 'PARTIAL',
          clientId: body.clientId,
          clientName: client.name,
          companyName: config.companyName,
          syncedAt: new Date().toISOString(),
          durationMs: Date.now() - startTime,
          counts,
          results,
          errors,
        },
      });
    } catch (err) {
      request.log.error(err, 'Tally sync failed');
      return reply.status(500).send({
        success: false,
        error: { code: 'SYNC_ERROR', message: 'Tally sync failed' },
      });
    }
  });

  // ── Get sync history for a client ─────────────────────────────────────────
  server.get('/tally/history/:clientId', {
    onRequest: [server.authenticate],
  }, async (request, reply) => {
    try {
      const { clientId } = request.params as { clientId: string };
      const decoded = await request.jwtVerify<{ sub: string; firmId: string }>();

      const client = await prisma.client.findFirst({
        where: { id: clientId, firm_id: decoded.firmId },
      });

      if (!client) {
        return reply.status(404).send({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Client not found' },
        });
      }

      const history = await prisma.auditTrailEntry.findMany({
        where: {
          document_id: clientId,
          document_type: 'TALLY_SYNC',
        },
        orderBy: { created_at: 'desc' },
        take: 20,
        include: {
          actor: { select: { name: true, email: true } },
        },
      });

      return reply.send({
        success: true,
        data: history.map((h) => ({
          id: h.id,
          action: h.action,
          syncedAt: h.created_at.toISOString(),
          syncedBy: h.actor?.name ?? 'Unknown',
          metadata: h.metadata,
        })),
      });
    } catch (err) {
      request.log.error(err, 'Tally history fetch failed');
      return reply.status(500).send({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to load sync history' },
      });
    }
  });
}

// ─── Helper: Build XML for different sync types ─────────────────────────────

function buildSyncXml(type: string, companyName: string, fromDate?: string, toDate?: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const dateFilter = fromDate && toDate
    ? `<SVFROMDATE>${fromDate.replace(/-/g, '')}</SVFROMDATE><SVTODATE>${toDate.replace(/-/g, '')}</SVTODATE>`
    : '';

  const reportMap: Record<string, string> = {
    COMPANY_INFO: 'List of Companies',
    LEDGER_LIST: 'List of Ledgers',
    VOUCHER_LIST: 'Day Book',
    STOCK_ITEMS: 'List of Stock Items',
    OUTSTANDING: 'Bills Receivable',
    GST_SUMMARY: 'GSTR1',
    TRIAL_BALANCE: 'Trial Balance',
  };

  const reportName = reportMap[type] || 'List of Companies';

  return `<ENVELOPE>
  <HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>
  <BODY><EXPORTDATA><REQUESTDESC>
    <STATICVARIABLES>
      <SVCURRENTCOMPANY>${esc(companyName)}</SVCURRENTCOMPANY>
      <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      ${dateFilter}
    </STATICVARIABLES>
    <REPORTNAME>${reportName}</REPORTNAME>
  </REQUESTDESC></EXPORTDATA></BODY>
</ENVELOPE>`;
}
