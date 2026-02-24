/**
 * Axiom Platform — Notification Routes
 *
 * WhatsApp, SMS, and Email notification management for CA firms.
 */

import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { rbac } from '../middleware/rbac.js';
import { UserRole, type AuthenticatedUser } from '../types/index.js';
import { prisma } from '../config/prisma.js';

const sendNotificationSchema = z.object({
  clientId: z.string().min(1),
  type: z.enum(['SMS', 'WHATSAPP', 'EMAIL']),
  template: z.string().min(1),
  message: z.string().min(1).max(1000),
});

const bulkNotificationSchema = z.object({
  clientIds: z.array(z.string().min(1)).min(1),
  type: z.enum(['SMS', 'WHATSAPP', 'EMAIL']),
  template: z.string().min(1),
  message: z.string().min(1).max(1000),
});

export default async function notificationRoutes(fastify: FastifyInstance): Promise<void> {

  // GET /notifications/templates
  fastify.get('/notifications/templates', {
    onRequest: [fastify.authenticate],
  }, async (_request: FastifyRequest, reply: FastifyReply) => {
    const templates = [
      {
        id: 'gst_reminder',
        name: 'GST Filing Reminder',
        message: 'Dear {clientName}, your GST return for the period is due on {dueDate}. Please share your purchase and sales registers at the earliest. — {firmName}',
        variables: ['clientName', 'dueDate', 'firmName'],
      },
      {
        id: 'itr_reminder',
        name: 'ITR Filing Reminder',
        message: 'Dear {clientName}, the last date for filing ITR for AY {assessmentYear} is {dueDate}. Kindly submit your Form 16, bank statements, and investment proofs. — {firmName}',
        variables: ['clientName', 'assessmentYear', 'dueDate', 'firmName'],
      },
      {
        id: 'invoice_reminder',
        name: 'Invoice Payment Reminder',
        message: 'Dear {clientName}, a friendly reminder that invoice {invoiceNumber} of Rs. {amount} is due on {dueDate}. Please arrange payment at the earliest. — {firmName}',
        variables: ['clientName', 'invoiceNumber', 'amount', 'dueDate', 'firmName'],
      },
      {
        id: 'document_request',
        name: 'Document Request',
        message: 'Dear {clientName}, we require the following documents for your {purpose}: {documentList}. Kindly share via WhatsApp or email at your convenience. — {firmName}',
        variables: ['clientName', 'purpose', 'documentList', 'firmName'],
      },
    ];

    return reply.send({ success: true, data: templates });
  });

  // POST /notifications/send
  fastify.post('/notifications/send', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = sendNotificationSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid notification data.', details: parse.error.flatten().fieldErrors },
      });
    }

    const user = request.user as AuthenticatedUser;
    const { clientId, type, template, message } = parse.data;

    // Mock: create as SENT immediately (real integration would use Twilio/Gupshup)
    const notification = await prisma.notification.create({
      data: {
        client_id: clientId,
        user_id: user.id,
        firm_id: user.firmId,
        type,
        template,
        message,
        status: 'SENT',
        sent_at: new Date(),
      },
    });

    return reply.status(201).send({ success: true, data: notification });
  });

  // POST /notifications/bulk
  fastify.post('/notifications/bulk', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const parse = bulkNotificationSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid bulk notification data.' },
      });
    }

    const user = request.user as AuthenticatedUser;
    const { clientIds, type, template, message } = parse.data;

    const notifications = await prisma.notification.createMany({
      data: clientIds.map((clientId) => ({
        client_id: clientId,
        user_id: user.id,
        firm_id: user.firmId,
        type,
        template,
        message,
        status: 'SENT' as const,
        sent_at: new Date(),
      })),
    });

    return reply.status(201).send({ success: true, data: { count: notifications.count } });
  });

  // GET /notifications/history
  fastify.get('/notifications/history', {
    onRequest: [fastify.authenticate, rbac([UserRole.PARTNER, UserRole.MANAGER, UserRole.ASSOCIATE])],
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const user = request.user as AuthenticatedUser;

    const notifications = await prisma.notification.findMany({
      where: { firm_id: user.firmId },
      orderBy: { created_at: 'desc' },
      take: 100,
      include: {
        client: { select: { id: true, name: true, pan: true } },
      },
    });

    return reply.send({ success: true, data: notifications });
  });
}
