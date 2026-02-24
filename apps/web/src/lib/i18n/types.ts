export type Locale = "en" | "te" | "hi";

export interface TranslationKeys {
  // Sidebar
  "nav.overview": string;
  "nav.dashboard": string;
  "nav.compliance": string;
  "nav.tax": string;
  "nav.gst": string;
  "nav.brsr": string;
  "nav.advisory": string;
  "nav.vcfo": string;
  "nav.fundraising": string;
  "nav.admin": string;
  "nav.clients": string;
  "nav.auditTrail": string;
  "nav.settings": string;
  "nav.practiceManagement": string;
  "nav.billing": string;
  "nav.notifications": string;
  "nav.bulkItr": string;
  "nav.shortcuts": string;
  "nav.help": string;
  "nav.collapse": string;

  // Header
  "header.search": string;
  "header.signOut": string;
  "header.profile": string;
  "header.settings": string;
  "header.auditLog": string;

  // Dashboard
  "dashboard.morning": string;
  "dashboard.afternoon": string;
  "dashboard.evening": string;
  "dashboard.subtitle": string;
  "dashboard.activeClients": string;
  "dashboard.filingsPending": string;
  "dashboard.activeAlerts": string;
  "dashboard.revenueFY": string;
  "dashboard.recentActivity": string;
  "dashboard.viewAll": string;
  "dashboard.upcomingDeadlines": string;
  "dashboard.complianceHealth": string;
  "dashboard.gstCompliance": string;
  "dashboard.itFilings": string;
  "dashboard.brsrEsg": string;
  "dashboard.allClear": string;
  "dashboard.needsAttention": string;
  "dashboard.noActivity": string;
  "dashboard.noDeadlines": string;
  "dashboard.viewCalendar": string;
  "dashboard.overdue": string;
  "dashboard.daysLeft": string;
  "dashboard.loading": string;

  // Status
  "status.completed": string;
  "status.pending": string;
  "status.actionNeeded": string;
  "status.inReview": string;
  "status.draft": string;
  "status.approved": string;
  "status.filed": string;
  "status.sent": string;
  "status.paid": string;
  "status.overdue": string;
  "status.cancelled": string;
  "status.queued": string;
  "status.delivered": string;
  "status.failed": string;

  // Tax
  "tax.title": string;
  "tax.subtitle": string;
  "tax.searchSections": string;
  "tax.computations": string;
  "tax.reviewQueue": string;
  "tax.filingStatus": string;
  "tax.accept": string;
  "tax.reject": string;
  "tax.totalFilings": string;
  "tax.client": string;
  "tax.regime": string;
  "tax.grossIncome": string;
  "tax.taxPayable": string;
  "tax.aiConfidence": string;

  // GST
  "gst.title": string;
  "gst.subtitle": string;
  "gst.totalInvoices": string;
  "gst.matched": string;
  "gst.mismatched": string;
  "gst.matchRate": string;
  "gst.itcAtRisk": string;
  "gst.lapseBreakdown": string;
  "gst.lapseReason": string;
  "gst.responsibility": string;
  "gst.recommendedAction": string;
  "gst.autoResolves": string;
  "gst.supplierIssues": string;
  "gst.clientIssues": string;
  "gst.systemAuto": string;
  "gst.critical": string;
  "gst.lapse.supplierNotFiled": string;
  "gst.lapse.periodMismatch": string;
  "gst.lapse.amountMismatch": string;
  "gst.lapse.taxHeadMismatch": string;
  "gst.lapse.creditNotePending": string;
  "gst.lapse.missingInBooks": string;
  "gst.lapse.wrongGstin": string;
  "gst.lapse.duplicateEntry": string;
  "gst.lapse.cancelledGstin": string;
  "gst.lapse.timeBarred": string;
  "gst.lapse.blockedItc": string;
  "gst.lapse.rcmMismatch": string;
  "gst.resp.supplier": string;
  "gst.resp.client": string;
  "gst.resp.system": string;

  // BRSR
  "brsr.title": string;
  "brsr.subtitle": string;

  // vCFO
  "vcfo.title": string;
  "vcfo.subtitle": string;

  // Billing
  "billing.title": string;
  "billing.subtitle": string;
  "billing.allInvoices": string;
  "billing.pendingTab": string;
  "billing.paidTab": string;
  "billing.overdueTab": string;
  "billing.createInvoice": string;
  "billing.totalOutstanding": string;
  "billing.collectedThisMonth": string;
  "billing.overdueAmount": string;
  "billing.totalBilled": string;
  "billing.client": string;
  "billing.amount": string;
  "billing.gstAmount": string;
  "billing.dueDate": string;
  "billing.description": string;
  "billing.recordPayment": string;
  "billing.paymentMethod": string;
  "billing.reference": string;
  "billing.paymentDate": string;
  "billing.notes": string;
  "billing.invoiceNumber": string;
  "billing.markSent": string;

  // Notifications
  "notif.title": string;
  "notif.subtitle": string;
  "notif.sendNotification": string;
  "notif.history": string;
  "notif.selectClient": string;
  "notif.selectTemplate": string;
  "notif.message": string;
  "notif.send": string;
  "notif.bulkSend": string;
  "notif.gstReminder": string;
  "notif.itrReminder": string;
  "notif.invoiceReminder": string;
  "notif.documentRequest": string;
  "notif.channel": string;

  // Bulk ITR
  "bulkItr.title": string;
  "bulkItr.subtitle": string;
  "bulkItr.notStarted": string;
  "bulkItr.docsCollected": string;
  "bulkItr.aiComputed": string;
  "bulkItr.underReview": string;
  "bulkItr.filed": string;
  "bulkItr.startComputation": string;
  "bulkItr.sendReminder": string;
  "bulkItr.progress": string;
  "bulkItr.assessmentYear": string;

  // Login
  "login.title": string;
  "login.subtitle": string;
  "login.email": string;
  "login.password": string;
  "login.signIn": string;
  "login.signingIn": string;
  "login.demoAccounts": string;
  "login.copyright": string;

  // Footer
  "footer.version": string;
  "footer.commandPalette": string;
  "footer.shortcuts": string;

  // Common
  "common.loading": string;
  "common.save": string;
  "common.cancel": string;
  "common.delete": string;
  "common.edit": string;
  "common.search": string;
  "common.actions": string;
  "common.noResults": string;
  "common.retry": string;
  "common.all": string;

  // Billing extras
  "billing.outstanding": string;
  "billing.sent": string;
  "billing.paid": string;
  "billing.overdue": string;

  // Notifications extras
  "notif.template": string;
  "notif.selectClients": string;
}
