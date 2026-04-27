/**
 * Onboarding Email Templates
 *
 * Each function returns { subject, html, text } for use by notification-service.
 * HTML is kept minimal and inline-styled for maximum email client compatibility.
 */

import { EmailTemplate } from '../types';

/**
 * Escape HTML special characters to prevent XSS in email templates.
 */
function escapeHtml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Escape a URL for safe use in href attributes.
 * Allows only http/https protocols and escapes HTML entities.
 */
function escapeUrl(url: string): string {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return '';
  }
  return escapeHtml(trimmed);
}

function wrap(title: string, body: string): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    `<title>${escapeHtml(title)}</title></head>`,
    '<body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:#f4f4f7;color:#333">',
    '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden">',
    '<tr><td style="background:#1a73e8;padding:24px;text-align:center">',
    '<h1 style="margin:0;color:#fff;font-size:24px">RideFlow</h1></td></tr>',
    `<tr><td style="padding:32px 24px">${body}</td></tr>`,
    '<tr><td style="padding:16px 24px;text-align:center;font-size:12px;color:#999">',
    'RideFlow Inc. | You received this email because you signed up for RideFlow.</td></tr>',
    '</table></body></html>',
  ].join('');
}

function btn(href: string, label: string): string {
  return (
    `<a href="${escapeUrl(href)}" style="display:inline-block;padding:12px 28px;background:#1a73e8;` +
    `color:#fff;text-decoration:none;border-radius:6px;font-weight:bold">${escapeHtml(label)}</a>`
  );
}

export function welcomeEmail(name: string, verifyUrl: string): EmailTemplate {
  const subject = 'Welcome to RideFlow — Verify your email';
  const safeName = escapeHtml(name);
  const safeUrl = escapeUrl(verifyUrl);
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${safeName},</h2>`,
    '<p>Thanks for signing up for RideFlow! Please verify your email to get started.</p>',
    `<p style="text-align:center;margin:24px 0">${btn(verifyUrl, 'Verify Email')}</p>`,
    '<p style="font-size:13px;color:#666">If the button does not work, copy and paste this URL into your browser:</p>',
    `<p style="font-size:13px;word-break:break-all;color:#1a73e8">${safeUrl}</p>`,
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nThanks for signing up for RideFlow! Verify your email:\n${verifyUrl}\n`,
  };
}

export function trialStartedEmail(
  name: string,
  tenantName: string,
  trialEndDate: string,
): EmailTemplate {
  const safeName = escapeHtml(name);
  const safeTenantName = escapeHtml(tenantName);
  const safeTrialEndDate = escapeHtml(trialEndDate);
  const subject = `Your ${safeTenantName} trial has started`;
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${safeName},</h2>`,
    `<p>Great news! Your <strong>${safeTenantName}</strong> workspace is ready and your free trial is active until <strong>${safeTrialEndDate}</strong>.</p>`,
    '<p>Here is what you can do next:</p>',
    '<ul><li>Configure your brand and payment gateway</li>',
    '<li>Invite your first driver</li>',
    '<li>Create your first ride</li></ul>',
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nYour ${tenantName} workspace is ready. Trial ends ${trialEndDate}.\n`,
  };
}

export function trialEndingEmail(
  name: string,
  daysLeft: number,
  upgradeUrl: string,
): EmailTemplate {
  const safeName = escapeHtml(name);
  const subject = `Your RideFlow trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${safeName},</h2>`,
    `<p>Your free trial ends in <strong>${escapeHtml(String(daysLeft))} day${daysLeft === 1 ? '' : 's'}</strong>. Upgrade now to keep your workspace running.</p>`,
    `<p style="text-align:center;margin:24px 0">${btn(upgradeUrl, 'Upgrade Now')}</p>`,
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nYour trial ends in ${daysLeft} day(s). Upgrade: ${upgradeUrl}\n`,
  };
}

export function paymentFailedEmail(name: string, retryUrl: string): EmailTemplate {
  const safeName = escapeHtml(name);
  const subject = 'RideFlow — Payment failed';
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${safeName},</h2>`,
    '<p>We were unable to process your payment. Please update your payment method to avoid service interruption.</p>',
    `<p style="text-align:center;margin:24px 0">${btn(retryUrl, 'Update Payment')}</p>`,
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nPayment failed. Update your payment method: ${retryUrl}\n`,
  };
}

export function paymentSuccessEmail(
  name: string,
  planName: string,
  amount: string,
): EmailTemplate {
  const safeName = escapeHtml(name);
  const safeAmount = escapeHtml(amount);
  const safePlanName = escapeHtml(planName);
  const subject = 'RideFlow — Payment received';
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${safeName},</h2>`,
    `<p>We received your payment of <strong>${safeAmount}</strong> for the <strong>${safePlanName}</strong> plan. Thank you!</p>`,
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nPayment of ${amount} received for the ${planName} plan.\n`,
  };
}

export function planChangedEmail(
  name: string,
  oldPlan: string,
  newPlan: string,
): EmailTemplate {
  const safeName = escapeHtml(name);
  const safeOldPlan = escapeHtml(oldPlan);
  const safeNewPlan = escapeHtml(newPlan);
  const subject = `RideFlow — Plan changed to ${safeNewPlan}`;
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${safeName},</h2>`,
    `<p>Your plan has been updated from <strong>${safeOldPlan}</strong> to <strong>${safeNewPlan}</strong>.</p>`,
    '<p>The change takes effect immediately. You can review your billing details in the dashboard.</p>',
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nYour plan changed from ${oldPlan} to ${newPlan}.\n`,
  };
}
