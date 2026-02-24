/**
 * Axiom Platform — Billing & Invoicing Routes
 *
 * Fee tracking, invoice management, and payment recording for CA firms.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { rbac } from '../middleware/rbac.js';
import { UserRole, type AuthenticatedUser } from '../types/index.js';
import { prisma } from '../config/prisma.js';

const createInvoiceSchema = z.object({
  clientId: z.string().min(1),
  amount: z.number().positive(),
  gstAmount: z.number().min(0).default(0),
  description: z.string().min(1).max(500),
  dueDate: z.string(),
});

const updateInvoiceSchema = z.object({
  status: z.enum(['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED']).optional(),
  amount: z.number().positive().optional(),
  gstAmount: z.number().min(0).optional(),
  description: z.string().min(1).max(500).optional(),
  dueDate: z.string().optional(),
});

const createPaymentSchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['CASH', 'UPI', 'NEFT', 'CHEQUE']),
  reference: z.string().optional(),
  paymentDate: z.string(),
  notes: z.string().optional(),
});

export default async function billingRoutes(fastify: FastifyInstance): Promise<void> {

  // GET /invoices
  fastify.get('/invoices', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as AuthenticatedUser;
    const { status } = request.query as { status?: string };

    const where: Record<string, unknown> = { firm_id: user.firmId };
    if (status) where['status'] = status;

    const invoices = await prisma.invoice.findMany({
      where,
      include: {
        client: { select: { id: true, name: true, pan: true } },
        payments: { orderBy: { payment_date: 'desc' } },
      },
      orderBy: { created_at: 'desc' },
    });

    return reply.send({ success: true, data: invoices });
  });

  // POST /invoices
  fastify.post('/invoices', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = createInvoiceSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid invoice data.', details: parse.error.flatten().fieldErrors },
      });
    }

    const user = request.user as AuthenticatedUser;
    const { clientId, amount, gstAmount, description, dueDate } = parse.data;

    const count = await prisma.invoice.count({ where: { firm_id: user.firmId } });
    const now = new Date();
    const invoiceNumber = `AX-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${String(count + 1).padStart(4, '0')}`;

    const invoice = await prisma.invoice.create({
      data: {
        client_id: clientId,
        firm_id: user.firmId,
        amount,
        gst_amount: gstAmount,
        description,
        due_date: new Date(dueDate),
        invoice_number: invoiceNumber,
        status: 'DRAFT',
      },
      include: { client: { select: { id: true, name: true, pan: true } } },
    });

    return reply.status(201).send({ success: true, data: invoice });
  });

  // GET /invoices/:id
  fastify.get('/invoices/:id', {
    onRequest: [fastify.authenticate],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { client: true, payments: { orderBy: { payment_date: 'desc' } } },
    });
    if (!invoice) {
      return reply.status(404).send({ success: false, error: { code: 'NOT_FOUND', message: 'Invoice not found' } });
    }
    return reply.send({ success: true, data: invoice });
  });

  // PATCH /invoices/:id
  fastify.patch('/invoices/:id', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const parse = updateInvoiceSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid update data.' },
      });
    }

    const data: Record<string, unknown> = {};
    if (parse.data.status) data['status'] = parse.data.status;
    if (parse.data.amount) data['amount'] = parse.data.amount;
    if (parse.data.gstAmount !== undefined) data['gst_amount'] = parse.data.gstAmount;
    if (parse.data.description) data['description'] = parse.data.description;
    if (parse.data.dueDate) data['due_date'] = new Date(parse.data.dueDate);

    const updated = await prisma.invoice.update({ where: { id }, data });
    return reply.send({ success: true, data: updated });
  });

  // POST /invoices/:id/payments
  fastify.post('/invoices/:id/payments', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const parse = createPaymentSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid payment data.' },
      });
    }

    const payment = await prisma.payment.create({
      data: {
        invoice_id: id,
        amount: parse.data.amount,
        method: parse.data.method,
        reference: parse.data.reference,
        payment_date: new Date(parse.data.paymentDate),
        notes: parse.data.notes,
      },
    });

    // Auto-mark invoice as PAID if fully paid
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { payments: true },
    });
    if (invoice) {
      const totalPaid = invoice.payments.reduce((s, p) => s + Number(p.amount), 0);
      if (totalPaid >= Number(invoice.amount) + Number(invoice.gst_amount)) {
        await prisma.invoice.update({ where: { id }, data: { status: 'PAID' } });
      }
    }

    return reply.status(201).send({ success: true, data: payment });
  });

  // GET /billing/summary
  fastify.get('/billing/summary', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as AuthenticatedUser;

    const invoices = await prisma.invoice.findMany({
      where: { firm_id: user.firmId },
      include: { payments: true },
    });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let totalOutstanding = 0;
    let collectedThisMonth = 0;
    let overdueAmount = 0;
    let totalBilled = 0;

    for (const inv of invoices) {
      const total = Number(inv.amount) + Number(inv.gst_amount);
      const paid = inv.payments.reduce((s, p) => s + Number(p.amount), 0);
      totalBilled += total;

      if (inv.status !== 'PAID' && inv.status !== 'CANCELLED') {
        totalOutstanding += total - paid;
      }
      if (inv.status === 'OVERDUE' || (inv.due_date < now && inv.status === 'SENT')) {
        overdueAmount += total - paid;
      }
      for (const p of inv.payments) {
        if (p.payment_date >= startOfMonth) {
          collectedThisMonth += Number(p.amount);
        }
      }
    }

    return reply.send({
      success: true,
      data: { totalOutstanding, collectedThisMonth, overdueAmount, totalBilled },
    });
  });
}
