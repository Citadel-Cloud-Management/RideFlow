/**
 * Onboarding Email Templates
 *
 * Each function returns { subject, html, text } for use by notification-service.
 * HTML is kept minimal and inline-styled for maximum email client compatibility.
 */

import { EmailTemplate } from '../types';

function wrap(title: string, body: string): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    `<title>${title}</title></head>`,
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
    `<a href="${href}" style="display:inline-block;padding:12px 28px;background:#1a73e8;` +
    `color:#fff;text-decoration:none;border-radius:6px;font-weight:bold">${label}</a>`
  );
}

export function welcomeEmail(name: string, verifyUrl: string): EmailTemplate {
  const subject = 'Welcome to RideFlow — Verify your email';
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${name},</h2>`,
    '<p>Thanks for signing up for RideFlow! Please verify your email to get started.</p>',
    `<p style="text-align:center;margin:24px 0">${btn(verifyUrl, 'Verify Email')}</p>`,
    '<p style="font-size:13px;color:#666">If the button does not work, copy and paste this URL into your browser:</p>',
    `<p style="font-size:13px;word-break:break-all;color:#1a73e8">${verifyUrl}</p>`,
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
  const subject = `Your ${tenantName} trial has started`;
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${name},</h2>`,
    `<p>Great news! Your <strong>${tenantName}</strong> workspace is ready and your free trial is active until <strong>${trialEndDate}</strong>.</p>`,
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
  const subject = `Your RideFlow trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${name},</h2>`,
    `<p>Your free trial ends in <strong>${daysLeft} day${daysLeft === 1 ? '' : 's'}</strong>. Upgrade now to keep your workspace running.</p>`,
    `<p style="text-align:center;margin:24px 0">${btn(upgradeUrl, 'Upgrade Now')}</p>`,
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nYour trial ends in ${daysLeft} day(s). Upgrade: ${upgradeUrl}\n`,
  };
}

export function paymentFailedEmail(name: string, retryUrl: string): EmailTemplate {
  const subject = 'RideFlow — Payment failed';
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${name},</h2>`,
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
  const subject = 'RideFlow — Payment received';
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${name},</h2>`,
    `<p>We received your payment of <strong>${amount}</strong> for the <strong>${planName}</strong> plan. Thank you!</p>`,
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
  const subject = `RideFlow — Plan changed to ${newPlan}`;
  const body = [
    `<h2 style="margin:0 0 16px">Hi ${name},</h2>`,
    `<p>Your plan has been updated from <strong>${oldPlan}</strong> to <strong>${newPlan}</strong>.</p>`,
    '<p>The change takes effect immediately. You can review your billing details in the dashboard.</p>',
  ].join('');

  return {
    subject,
    html: wrap(subject, body),
    text: `Hi ${name},\n\nYour plan changed from ${oldPlan} to ${newPlan}.\n`,
  };
}
