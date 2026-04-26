/**
 * Billing email templates for RideFlow.
 * All templates return { subject, html, text } with responsive inline-CSS HTML
 * suitable for major email clients (Gmail, Outlook, Apple Mail).
 */

// ---------------------------------------------------------------------------
// Shared layout wrapper
// ---------------------------------------------------------------------------

function wrapLayout(bodyContent: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;padding:24px 0;">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <!-- Header -->
      <tr>
        <td style="background-color:#2563EB;padding:24px 32px;">
          <h1 style="margin:0;font-size:22px;color:#ffffff;font-weight:700;">RideFlow</h1>
        </td>
      </tr>
      <!-- Body -->
      <tr>
        <td style="padding:32px;">
          ${bodyContent}
        </td>
      </tr>
      <!-- Footer -->
      <tr>
        <td style="background-color:#f9fafb;padding:20px 32px;border-top:1px solid #e5e7eb;">
          <p style="margin:0;font-size:12px;color:#6b7280;line-height:1.6;">
            &copy; ${new Date().getFullYear()} RideFlow Inc. All rights reserved.<br>
            You received this email because you are a RideFlow platform administrator.
          </p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function ctaButton(label: string, url: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;">
  <tr><td style="background-color:#2563EB;border-radius:6px;padding:12px 28px;">
    <a href="${url}" style="color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;display:inline-block;">${label}</a>
  </td></tr>
</table>`;
}

// ---------------------------------------------------------------------------
// Template helpers
// ---------------------------------------------------------------------------

interface EmailTemplate {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

function heading(text: string): string {
  return `<h2 style="margin:0 0 16px;font-size:20px;color:#111827;">${text}</h2>`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 14px;font-size:15px;color:#374151;line-height:1.6;">${text}</p>`;
}

function divider(): string {
  return `<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0;">`;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export function trialWelcome(
  name: string,
  tenantName: string,
  trialEndDate: string,
): EmailTemplate {
  const subject = `Welcome to RideFlow — Your trial has started!`;
  const html = wrapLayout(`
    ${heading(`Welcome aboard, ${name}!`)}
    ${paragraph(`Your organisation <strong>${tenantName}</strong> is now set up on RideFlow. Your free trial is active until <strong>${trialEndDate}</strong>.`)}
    ${paragraph(`During your trial you have full access to all platform features, including real-time ride tracking, driver management, multi-gateway payments, and analytics.`)}
    ${paragraph(`Here are a few things to get started:`)}
    <ul style="margin:0 0 14px;padding-left:20px;font-size:15px;color:#374151;line-height:1.8;">
      <li>Configure your payment gateways</li>
      <li>Invite drivers and riders</li>
      <li>Customize your branding</li>
    </ul>
    ${paragraph(`If you have any questions, our support team is here to help.`)}
  `);
  const text = [
    `Welcome aboard, ${name}!`,
    ``,
    `Your organisation "${tenantName}" is now set up on RideFlow.`,
    `Your free trial is active until ${trialEndDate}.`,
    ``,
    `During your trial you have full access to all platform features.`,
    `Get started by configuring payment gateways, inviting drivers and riders, and customizing your branding.`,
    ``,
    `If you have any questions, our support team is here to help.`,
  ].join('\n');

  return { subject, html, text };
}

export function trialEnding(
  name: string,
  daysLeft: number,
  upgradeUrl: string,
): EmailTemplate {
  const subject = `Your RideFlow trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  const html = wrapLayout(`
    ${heading(`Your trial is ending soon`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`Your RideFlow trial expires in <strong>${daysLeft} day${daysLeft === 1 ? '' : 's'}</strong>. To continue using the platform without interruption, please upgrade to a paid plan.`)}
    ${paragraph(`Upgrading takes less than a minute and ensures your drivers, riders, and operational data remain fully accessible.`)}
    ${ctaButton('Upgrade Now', upgradeUrl)}
    ${paragraph(`If you have any questions about our plans, reply to this email or contact our sales team.`)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `Your RideFlow trial expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}.`,
    `Upgrade now to continue without interruption: ${upgradeUrl}`,
    ``,
    `If you have any questions about our plans, reply to this email.`,
  ].join('\n');

  return { subject, html, text };
}

export function paymentReceipt(
  name: string,
  amount: string,
  currency: string,
  invoiceUrl: string,
  planName: string,
): EmailTemplate {
  const subject = `Payment received — ${currency} ${amount}`;
  const html = wrapLayout(`
    ${heading(`Payment received`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`We've successfully processed your payment.`)}
    ${divider()}
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:15px;color:#374151;">
      <tr><td style="padding:6px 0;"><strong>Plan</strong></td><td style="padding:6px 0;text-align:right;">${planName}</td></tr>
      <tr><td style="padding:6px 0;"><strong>Amount</strong></td><td style="padding:6px 0;text-align:right;">${currency} ${amount}</td></tr>
    </table>
    ${divider()}
    ${ctaButton('View Invoice', invoiceUrl)}
    ${paragraph(`Thank you for choosing RideFlow.`)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `Payment received.`,
    `Plan: ${planName}`,
    `Amount: ${currency} ${amount}`,
    ``,
    `View your invoice: ${invoiceUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export function paymentFailed(
  name: string,
  amount: string,
  retryUrl: string,
  nextRetryDate: string,
): EmailTemplate {
  const subject = `Action required — Payment failed`;
  const html = wrapLayout(`
    ${heading(`Payment unsuccessful`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`We were unable to process your payment of <strong>${amount}</strong>. This can happen if your card has expired or if there are insufficient funds.`)}
    ${paragraph(`We will automatically retry the payment on <strong>${nextRetryDate}</strong>. You can also retry manually using the button below.`)}
    ${ctaButton('Retry Payment', retryUrl)}
    ${paragraph(`If this issue persists, please update your payment method or contact support.`)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `We were unable to process your payment of ${amount}.`,
    `We will retry on ${nextRetryDate}. You can also retry manually: ${retryUrl}`,
    ``,
    `If this issue persists, please update your payment method or contact support.`,
  ].join('\n');

  return { subject, html, text };
}

export function planUpgraded(
  name: string,
  oldPlan: string,
  newPlan: string,
  effectiveDate: string,
): EmailTemplate {
  const subject = `Plan upgraded to ${newPlan}`;
  const html = wrapLayout(`
    ${heading(`You've upgraded your plan`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`Your subscription has been upgraded from <strong>${oldPlan}</strong> to <strong>${newPlan}</strong>, effective <strong>${effectiveDate}</strong>.`)}
    ${paragraph(`You now have access to all the features included in the ${newPlan} plan. Explore your expanded capabilities in the admin dashboard.`)}
    ${paragraph(`Thank you for growing with RideFlow!`)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `Your subscription has been upgraded from ${oldPlan} to ${newPlan}, effective ${effectiveDate}.`,
    `You now have access to all features in the ${newPlan} plan.`,
    ``,
    `Thank you for growing with RideFlow!`,
  ].join('\n');

  return { subject, html, text };
}

export function planDowngraded(
  name: string,
  oldPlan: string,
  newPlan: string,
  effectiveDate: string,
  removedFeatures: ReadonlyArray<string>,
): EmailTemplate {
  const subject = `Plan changed to ${newPlan}`;
  const featureList = removedFeatures
    .map((f) => `<li style="margin-bottom:4px;">${f}</li>`)
    .join('');
  const featureListText = removedFeatures.map((f) => `  - ${f}`).join('\n');

  const html = wrapLayout(`
    ${heading(`Your plan has changed`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`Your subscription has been changed from <strong>${oldPlan}</strong> to <strong>${newPlan}</strong>, effective <strong>${effectiveDate}</strong>.`)}
    ${paragraph(`The following features will no longer be available:`)}
    <ul style="margin:0 0 14px;padding-left:20px;font-size:15px;color:#374151;line-height:1.8;">
      ${featureList}
    </ul>
    ${paragraph(`If you change your mind, you can upgrade again at any time from the billing settings.`)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `Your subscription has been changed from ${oldPlan} to ${newPlan}, effective ${effectiveDate}.`,
    ``,
    `The following features will no longer be available:`,
    featureListText,
    ``,
    `You can upgrade again at any time from the billing settings.`,
  ].join('\n');

  return { subject, html, text };
}

export function subscriptionCancelled(
  name: string,
  endDate: string,
  reactivateUrl: string,
): EmailTemplate {
  const subject = `Subscription cancelled — access until ${endDate}`;
  const html = wrapLayout(`
    ${heading(`We're sorry to see you go`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`Your RideFlow subscription has been cancelled. You will continue to have access until <strong>${endDate}</strong>.`)}
    ${paragraph(`After that date, your account will switch to a limited free tier. Your data will be retained for 90 days.`)}
    ${paragraph(`Changed your mind? You can reactivate at any time before your access expires.`)}
    ${ctaButton('Reactivate Subscription', reactivateUrl)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `Your RideFlow subscription has been cancelled. You have access until ${endDate}.`,
    `After that date your account switches to a limited free tier. Data is retained for 90 days.`,
    ``,
    `Reactivate: ${reactivateUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export function invoiceReady(
  name: string,
  amount: string,
  invoiceUrl: string,
  dueDate: string,
): EmailTemplate {
  const subject = `New invoice — ${amount} due ${dueDate}`;
  const html = wrapLayout(`
    ${heading(`Your invoice is ready`)}
    ${paragraph(`Hi ${name},`)}
    ${paragraph(`A new invoice has been generated for your RideFlow subscription.`)}
    ${divider()}
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:15px;color:#374151;">
      <tr><td style="padding:6px 0;"><strong>Amount</strong></td><td style="padding:6px 0;text-align:right;">${amount}</td></tr>
      <tr><td style="padding:6px 0;"><strong>Due date</strong></td><td style="padding:6px 0;text-align:right;">${dueDate}</td></tr>
    </table>
    ${divider()}
    ${ctaButton('View Invoice', invoiceUrl)}
    ${paragraph(`Payment will be charged automatically to your payment method on file.`)}
  `);
  const text = [
    `Hi ${name},`,
    ``,
    `A new invoice has been generated.`,
    `Amount: ${amount}`,
    `Due date: ${dueDate}`,
    ``,
    `View invoice: ${invoiceUrl}`,
  ].join('\n');

  return { subject, html, text };
}
