import axios from 'axios';
import { config } from '../../config/index';
import { logger } from '../../config/logger';

const client = axios.create({
  baseURL: config.services.notification,
  timeout: 5000,
});

export const notificationClient = {
  /**
   * Notify user of subscription creation
   */
  async notifySubscriptionCreated(params: {
    userId: string;
    planName: string;
    trialDays?: number;
  }): Promise<void> {
    try {
      const body = params.trialDays
        ? `Welcome to ${params.planName}! Your ${params.trialDays}-day free trial has started.`
        : `Welcome to ${params.planName}! Your subscription is now active.`;

      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Subscription Activated',
        body,
        data: {
          type: 'subscription_created',
          planName: params.planName,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send subscription created notification');
    }
  },

  /**
   * Notify user of plan change (upgrade/downgrade)
   */
  async notifyPlanChanged(params: {
    userId: string;
    oldPlan: string;
    newPlan: string;
    changeType?: string;
    effectiveDate?: Date;
  }): Promise<void> {
    try {
      let title: string;
      let body: string;

      switch (params.changeType) {
        case 'upgrade':
          title = 'Plan Upgraded!';
          body = `Congratulations! You've upgraded to ${params.newPlan}. Enjoy your new benefits!`;
          break;
        case 'downgrade':
          title = 'Plan Change Scheduled';
          body = params.effectiveDate
            ? `Your plan will change to ${params.newPlan} on ${params.effectiveDate.toLocaleDateString()}. Until then, enjoy your current benefits!`
            : `Your plan has been changed to ${params.newPlan}.`;
          break;
        case 'interval_change':
          title = 'Billing Updated';
          body = `Your billing cycle has been updated for ${params.newPlan}.`;
          break;
        default:
          title = 'Plan Updated';
          body = `Your subscription has been updated to ${params.newPlan}.`;
      }

      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title,
        body,
        data: {
          type: 'plan_changed',
          oldPlan: params.oldPlan,
          newPlan: params.newPlan,
          changeType: params.changeType,
          effectiveDate: params.effectiveDate?.toISOString(),
        },
        priority: params.changeType === 'upgrade' ? 'high' : 'normal',
      });

      // Send email for plan changes
      await client.post('/api/v1/notifications/email', {
        userId: params.userId,
        template: 'plan_changed',
        data: {
          oldPlan: params.oldPlan,
          newPlan: params.newPlan,
          changeType: params.changeType,
          effectiveDate: params.effectiveDate,
        },
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send plan changed notification');
    }
  },

  /**
   * Notify user of subscription cancellation
   */
  async notifySubscriptionCancelled(params: {
    userId: string;
    planName: string;
    endDate: Date;
    immediately: boolean;
  }): Promise<void> {
    try {
      const body = params.immediately
        ? `Your ${params.planName} subscription has been cancelled.`
        : `Your ${params.planName} subscription will end on ${params.endDate.toLocaleDateString()}.`;

      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Subscription Cancelled',
        body,
        data: {
          type: 'subscription_cancelled',
          planName: params.planName,
          endDate: params.endDate.toISOString(),
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send cancellation notification');
    }
  },

  /**
   * Notify user of payment failure
   */
  async notifyPaymentFailed(params: {
    userId: string;
    amount: number;
    retryDate?: Date;
  }): Promise<void> {
    try {
      let body = `We couldn't process your subscription payment of $${params.amount.toFixed(2)}.`;
      if (params.retryDate) {
        body += ` We'll retry on ${params.retryDate.toLocaleDateString()}.`;
      }
      body += ' Please update your payment method.';

      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Payment Failed',
        body,
        data: {
          type: 'payment_failed',
          amount: params.amount,
          retryDate: params.retryDate?.toISOString(),
        },
        priority: 'high',
      });

      // Also send email
      await client.post('/api/v1/notifications/email', {
        userId: params.userId,
        template: 'payment_failed',
        data: {
          amount: params.amount,
          retryDate: params.retryDate,
        },
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send payment failed notification');
    }
  },

  /**
   * Notify user of upcoming renewal
   */
  async notifyUpcomingRenewal(params: {
    userId: string;
    planName: string;
    amount: number;
    renewalDate: Date;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Upcoming Renewal',
        body: `Your ${params.planName} subscription ($${params.amount.toFixed(2)}) will renew on ${params.renewalDate.toLocaleDateString()}.`,
        data: {
          type: 'upcoming_renewal',
          planName: params.planName,
          amount: params.amount,
          renewalDate: params.renewalDate.toISOString(),
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send renewal notification');
    }
  },

  /**
   * Notify user of trial ending soon
   */
  async notifyTrialEndingSoon(params: {
    userId: string;
    planName: string;
    daysLeft: number;
    amount: number;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Trial Ending Soon',
        body: `Your free trial of ${params.planName} ends in ${params.daysLeft} day${params.daysLeft === 1 ? '' : 's'}. You'll be charged $${params.amount.toFixed(2)}.`,
        data: {
          type: 'trial_ending',
          planName: params.planName,
          daysLeft: params.daysLeft,
          amount: params.amount,
        },
        priority: 'high',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send trial ending notification');
    }
  },

  /**
   * Send savings summary notification
   */
  async notifySavingsSummary(params: {
    userId: string;
    planName: string;
    totalSavings: number;
    ridesCompleted: number;
    period: string;
  }): Promise<void> {
    try {
      await client.post('/api/v1/notifications/push', {
        userId: params.userId,
        title: 'Your Monthly Savings',
        body: `With ${params.planName}, you saved $${params.totalSavings.toFixed(2)} across ${params.ridesCompleted} rides this month!`,
        data: {
          type: 'savings_summary',
          totalSavings: params.totalSavings,
          ridesCompleted: params.ridesCompleted,
          period: params.period,
        },
        priority: 'normal',
      });
    } catch (error) {
      logger.error({ error }, 'Failed to send savings summary notification');
    }
  },
};
