# RideFlow Admin Dashboard Guide

## Overview

The RideFlow Admin Dashboard is a comprehensive management interface for platform administrators, operations teams, and support staff. This guide covers all administrative functions and workflows.

---

## Table of Contents

1. [Accessing the Dashboard](#accessing-the-dashboard)
2. [Dashboard Overview](#dashboard-overview)
3. [User Management](#user-management)
4. [Driver Management](#driver-management)
5. [Ride Operations](#ride-operations)
6. [Payment Management](#payment-management)
7. [Promotions and Marketing](#promotions-and-marketing)
8. [Analytics and Reports](#analytics-and-reports)
9. [System Settings](#system-settings)
10. [Safety and Compliance](#safety-and-compliance)

---

## Accessing the Dashboard

### Login

1. Navigate to [admin.rideflow.com](https://admin.rideflow.com)
2. Enter your admin credentials
3. Complete two-factor authentication (if enabled)
4. Access granted to your role-specific features

### Role-Based Access

| Role | Access Level |
|------|--------------|
| Super Admin | Full system access |
| Operations Manager | Rides, drivers, users |
| Support Agent | User support, ride issues |
| Finance Admin | Payments, payouts, reports |
| Marketing Admin | Promotions, campaigns |
| Analytics Viewer | Reports only (read-only) |

### First-Time Setup

1. Receive admin invitation email
2. Click activation link
3. Set password (minimum 12 characters)
4. Configure 2FA (required for all admins)
5. Review admin policies
6. Begin using dashboard

---

## Dashboard Overview

### Main Dashboard Layout

```
+------------------------------------------------------------------+
|  [RideFlow Admin]        [Search]        [Notifications] [User]  |
+------------------------------------------------------------------+
|          |                                                        |
|  Menu    |   Key Metrics                                         |
|          |   +----------+ +----------+ +----------+ +----------+ |
| Dashboard|   | Active   | | Today's  | | Revenue  | | Online   | |
| Users    |   | Rides    | | Trips    | | Today    | | Drivers  | |
| Drivers  |   | 1,234    | | 15,432   | | $89,234  | | 567      | |
| Rides    |   +----------+ +----------+ +----------+ +----------+ |
| Payments |                                                        |
| Promos   |   Live Activity Map                                   |
| Reports  |   [Interactive map showing ride activity]             |
| Settings |                                                        |
|          |   Recent Activity                                      |
|          |   - New driver signup: John D.                        |
|          |   - High surge in Downtown (2.5x)                     |
|          |   - Payment dispute #4521 escalated                   |
|          |                                                        |
+------------------------------------------------------------------+
```

### Key Metrics Dashboard

| Metric | Description |
|--------|-------------|
| Active Rides | Currently in-progress trips |
| Today's Trips | Completed trips today |
| Revenue | Total revenue (configurable period) |
| Online Drivers | Drivers currently available |
| Average ETA | Average pickup wait time |
| Surge Areas | Zones with active surge pricing |
| Support Queue | Open support tickets |

### Quick Actions

- **View Live Map**: Real-time ride activity
- **Emergency Alerts**: Critical safety notifications
- **System Health**: Service status indicators
- **Recent Activity**: Latest platform events

---

## User Management

### Viewing Users

**Navigate to**: Menu > Users

**User List Features:**
- Search by name, email, phone
- Filter by status, tier, signup date
- Sort by any column
- Export to CSV

### User Profile Details

```
+------------------------------------------+
| User Profile: John Doe                   |
+------------------------------------------+
| Photo: [Image]  Status: Active           |
| Phone: +234-xxx-xxx-1234                 |
| Email: john@example.com                  |
| Joined: January 15, 2024                 |
| Total Rides: 127                         |
| Rating: 4.8                              |
| Loyalty Tier: Gold                       |
| Wallet Balance: $25.50                   |
+------------------------------------------+
| Actions:                                 |
| [View Rides] [Edit] [Suspend] [Delete]   |
+------------------------------------------+
```

### User Actions

| Action | Description | Permission |
|--------|-------------|------------|
| View Rides | See user's trip history | Support |
| Edit Profile | Modify user information | Support |
| Reset Password | Send password reset | Support |
| Suspend | Temporarily disable account | Manager |
| Unsuspend | Reactivate suspended account | Manager |
| Delete | Permanently remove account | Super Admin |
| Add Credit | Add promo credit to wallet | Manager |
| View Payments | See payment history | Finance |

### Handling User Issues

**Common Support Actions:**

1. **Account Locked**
   - Navigate to user profile
   - Check login attempts
   - Reset failed attempts or password

2. **Payment Issues**
   - View payment methods
   - Check transaction history
   - Process refund if needed

3. **Ride Disputes**
   - Review trip details
   - Check GPS data
   - Adjust fare if warranted

---

## Driver Management

### Driver Pipeline

```
Application --> Document Review --> Background Check -->
Vehicle Inspection --> Training --> Activation
```

### Viewing Drivers

**Navigate to**: Menu > Drivers

**Filter Options:**
- Status: Pending, Active, Suspended, Inactive
- Vehicle Type: Economy, Comfort, Premium, XL
- Rating: Filter by star rating
- Location: By city or zone
- Last Active: Time since last trip

### Driver Profile

```
+------------------------------------------+
| Driver: Michael Smith                     |
+------------------------------------------+
| Photo: [Image]  Status: Active           |
| Phone: +234-xxx-xxx-5678                 |
| Rating: 4.9 (1,234 trips)                |
| Joined: March 10, 2023                   |
+------------------------------------------+
| Vehicle: Toyota Camry 2021               |
| License Plate: ABC-123-XYZ               |
| Vehicle Type: Comfort                     |
+------------------------------------------+
| Documents:                                |
| - License: Valid (exp: 2025-06-15)       |
| - Insurance: Valid (exp: 2024-12-01)     |
| - Background: Passed                      |
+------------------------------------------+
| This Week: 45 trips | $678 earned        |
+------------------------------------------+
```

### Driver Approval Workflow

1. **Review Application**
   - Check submitted documents
   - Verify photo quality
   - Confirm vehicle details

2. **Document Verification**
   - Driver's license validity
   - Vehicle registration
   - Insurance coverage

3. **Background Check**
   - Review background check results
   - Flag any concerns
   - Approve or reject

4. **Vehicle Inspection**
   - Confirm inspection completed
   - Review inspection report
   - Note any issues

5. **Activate Driver**
   - Toggle status to Active
   - Send welcome notification
   - Driver can go online

### Driver Actions

| Action | Description |
|--------|-------------|
| Approve | Activate new driver |
| Suspend | Temporarily disable |
| Deactivate | Permanent removal |
| Update Vehicle | Change vehicle info |
| View Earnings | See payment history |
| Send Message | Direct notification |
| Adjust Rating | Manual rating override |

### Document Expiry Tracking

- Dashboard shows expiring documents
- Automatic alerts 30 days before
- Driver notified to update
- Auto-suspend if expired

---

## Ride Operations

### Live Operations View

**Navigate to**: Menu > Rides > Live

**Features:**
- Real-time map of active rides
- Driver locations
- Surge pricing zones
- Matching queue

### Ride Statuses

| Status | Description |
|--------|-------------|
| Requested | Rider waiting for match |
| Matched | Driver assigned |
| Driver En Route | Driver heading to pickup |
| Arrived | Driver at pickup |
| In Progress | Trip underway |
| Completed | Trip finished |
| Cancelled | Trip cancelled |
| Disputed | Under review |

### Viewing Ride Details

```
+------------------------------------------+
| Ride #RF-2024-001234                      |
+------------------------------------------+
| Status: Completed                         |
| Date: January 15, 2024 14:32             |
+------------------------------------------+
| Rider: John D. (4.8)                     |
| Driver: Mike S. (4.9)                    |
| Vehicle: Toyota Camry - ABC123           |
+------------------------------------------+
| Pickup: 123 Main Street                  |
| Dropoff: 456 Oak Avenue                  |
| Distance: 12.5 km | Duration: 28 min     |
+------------------------------------------+
| Fare Breakdown:                          |
| Base: $5.00                              |
| Distance: $12.50                         |
| Time: $4.20                              |
| Surge (1.5x): $10.85                     |
| Total: $32.55                            |
| Tip: $5.00                               |
+------------------------------------------+
| [View Route] [Adjust Fare] [Issue Refund]|
+------------------------------------------+
```

### Ride Interventions

**Adjusting Fares:**
1. Select ride
2. Click "Adjust Fare"
3. Enter new amount
4. Provide reason
5. Rider/driver notified

**Processing Refunds:**
1. Select ride
2. Click "Issue Refund"
3. Choose: Full or Partial
4. Enter amount (if partial)
5. Confirm refund

**Cancellation Review:**
- View cancellation reason
- Check timing (before/after match)
- Review fee application
- Waive fee if appropriate

### Matching Issues

When rides aren't matching:
1. Check driver availability in area
2. Review surge levels
3. Verify rider payment method
4. Manually assign driver if needed

---

## Payment Management

### Transaction Overview

**Navigate to**: Menu > Payments

**Dashboard Shows:**
- Today's revenue
- Successful payments
- Failed payments
- Pending refunds
- Driver payouts due

### Payment Methods

**Supported Methods:**
- Credit/Debit Cards
- Mobile Money
- RideFlow Wallet
- Cash
- Corporate Accounts

### Processing Refunds

1. **Find Transaction**
   - Search by ride ID, user, or date

2. **Review Details**
   - Original charge amount
   - Payment method
   - Previous refunds

3. **Issue Refund**
   - Full or partial amount
   - Select reason
   - Add internal note

4. **Confirm**
   - Rider receives notification
   - Refund processed (2-5 days)

### Driver Payouts

**Payout Schedule:**
- Weekly automatic (Mondays)
- Instant available (fee applies)

**Managing Payouts:**
1. Navigate to Payments > Driver Payouts
2. View pending payouts
3. Process/hold as needed
4. Track payout status

**Payout Holds:**
- Fraud investigation
- Document expiry
- Rating issues
- Manual release required

### Financial Reports

| Report | Contents |
|--------|----------|
| Daily Revenue | Trips, fares, fees |
| Payout Summary | Driver earnings |
| Refund Report | All refunds issued |
| Commission Report | Platform earnings |
| Tax Report | Exportable for compliance |

---

## Promotions and Marketing

### Creating Promotions

**Navigate to**: Menu > Promotions > Create

**Promotion Types:**
- Percentage discount
- Fixed amount off
- Free ride (up to limit)
- Cashback

**Setting Up a Promo:**

```
Promotion Details:
+------------------------------------------+
| Name: SUMMER2024                         |
| Type: Percentage Discount                |
| Value: 20%                               |
| Max Discount: $10                        |
|                                          |
| Validity:                                |
| Start: 2024-06-01                        |
| End: 2024-08-31                          |
|                                          |
| Usage Limits:                            |
| Per User: 3                              |
| Total: 10,000                            |
|                                          |
| Conditions:                              |
| Min Fare: $10                            |
| Ride Types: All                          |
| Cities: Lagos, Abuja                     |
+------------------------------------------+
```

### Managing Active Promotions

**Actions:**
- View usage statistics
- Pause/resume promotion
- Extend end date
- Modify limits
- Deactivate early

### Referral Program

**Tracking Referrals:**
- View referrer/referee pairs
- Track conversion rates
- Manage referral credits
- Fraud detection

**Adjusting Rewards:**
- Set referrer bonus
- Set referee bonus
- Configure eligibility
- Set limits per user

---

## Analytics and Reports

### Available Reports

| Category | Reports |
|----------|---------|
| Rides | Trip volume, completion rate, cancellations |
| Revenue | Daily/weekly/monthly, by city, by type |
| Drivers | Utilization, ratings, churn |
| Users | Signups, retention, lifetime value |
| Operations | Wait times, surge frequency, demand heatmaps |

### Generating Reports

1. Navigate to Reports
2. Select report type
3. Choose date range
4. Apply filters (city, ride type, etc.)
5. Generate or schedule

### Scheduled Reports

**Set up automatic reports:**
- Daily operations summary
- Weekly financial report
- Monthly executive dashboard
- Custom schedule

**Delivery:**
- Email to recipients
- Download from dashboard
- API export (for integration)

### Real-Time Analytics

**Live Dashboard Shows:**
- Active rides per minute
- Driver availability
- Demand hotspots
- System performance

### Key Performance Indicators

| KPI | Target | Alert Threshold |
|-----|--------|-----------------|
| Completion Rate | > 95% | < 90% |
| Average Wait Time | < 5 min | > 8 min |
| Driver Utilization | > 60% | < 40% |
| Customer Rating | > 4.5 | < 4.0 |
| First-Time Conversion | > 70% | < 50% |

---

## System Settings

### Platform Configuration

**Navigate to**: Menu > Settings

**Configurable Areas:**

1. **Pricing**
   - Base fares by ride type
   - Per-km and per-minute rates
   - Surge thresholds
   - Cancellation fees

2. **Matching**
   - Search radius
   - Matching algorithm parameters
   - Driver timeout settings

3. **Notifications**
   - Email templates
   - SMS templates
   - Push notification settings

4. **Features**
   - Toggle feature flags
   - Beta features
   - A/B tests

### Managing Admins

**Super Admin Only:**

1. **Add New Admin**
   - Enter email
   - Assign role
   - Send invitation

2. **Modify Permissions**
   - Adjust role
   - Custom permissions
   - Temporary access

3. **Remove Admin**
   - Revoke access
   - Audit trail maintained

### Audit Logs

All admin actions are logged:
- Who performed action
- What was changed
- When it occurred
- Previous/new values

**Viewing Logs:**
1. Settings > Audit Logs
2. Filter by admin, action, date
3. Export for compliance

---

## Safety and Compliance

### Safety Dashboard

**Navigate to**: Menu > Safety

**Monitors:**
- Active SOS alerts
- Reported incidents
- Safety metrics
- Driver compliance

### Handling SOS Alerts

```
+------------------------------------------+
| ACTIVE SOS ALERT                         |
+------------------------------------------+
| Ride: RF-2024-001234                     |
| Time: 2 minutes ago                      |
|                                          |
| Rider: Jane D.                           |
| Driver: Mike S.                          |
| Location: [Live Map]                     |
|                                          |
| Actions:                                 |
| [Contact Rider] [Contact Driver]         |
| [Alert Emergency] [Resolve]              |
+------------------------------------------+
```

**SOS Response Protocol:**
1. Acknowledge alert immediately
2. Attempt contact with rider
3. Attempt contact with driver
4. Alert emergency services if needed
5. Document all actions
6. Follow up after resolution

### Incident Reports

**Reviewing Incidents:**
- View all reported incidents
- Categorize by type
- Assign for investigation
- Track resolution status

**Incident Types:**
- Safety concerns
- Harassment
- Accidents
- Lost items
- Fare disputes

### Compliance Management

**Driver Compliance:**
- Document expiry tracking
- Background check renewals
- Vehicle inspection schedule
- Training completion

**Platform Compliance:**
- Data privacy (GDPR, etc.)
- Financial regulations
- Local transportation laws
- Insurance requirements

### Safety Metrics

| Metric | Target |
|--------|--------|
| SOS Response Time | < 2 min |
| Incident Resolution | < 24 hours |
| Background Check Currency | 100% |
| Insurance Compliance | 100% |

---

## Support Resources

### Getting Help

- **Internal Documentation**: [docs.rideflow.com/admin](https://docs.rideflow.com/admin)
- **Training Videos**: [training.rideflow.com](https://training.rideflow.com)
- **IT Support**: it-support@rideflow.com
- **Emergency Escalation**: safety-ops@rideflow.com

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + K` | Global search |
| `Ctrl + /` | Keyboard shortcuts |
| `Ctrl + N` | New (context-dependent) |
| `Esc` | Close modal/panel |

### Best Practices

1. **Security**
   - Never share credentials
   - Lock screen when away
   - Use strong, unique password
   - Report suspicious activity

2. **Data Handling**
   - Access only needed information
   - Export only when necessary
   - Follow data retention policies
   - Protect user privacy

3. **Communication**
   - Use official templates
   - Document all interactions
   - Escalate when unsure
   - Maintain professionalism

---

## Appendix

### Glossary

| Term | Definition |
|------|------------|
| Surge | Dynamic pricing during high demand |
| Quest | Driver bonus for completing trips |
| Greenlight | Driver support hub |
| Pooling | Shared ride with multiple riders |
| ETA | Estimated time of arrival |

### Contact Directory

| Team | Contact |
|------|---------|
| Operations | ops@rideflow.com |
| Finance | finance@rideflow.com |
| Safety | safety@rideflow.com |
| Technical | tech-support@rideflow.com |
| Legal | legal@rideflow.com |

---

*This documentation is confidential and intended for authorized RideFlow administrators only.*
