import { prisma } from '../database';
import { logger } from '../config/logger';
import { Currency } from '../types';

// ===========================================
// TAX TYPES
// ===========================================

export interface TaxRate {
  rate: number;
  name: string;
  countryCode: string;
  isInclusive: boolean;
}

export interface TaxResult {
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  taxRate: number;
  taxName: string;
  countryCode: string;
  currency: Currency;
  calculatedAt: Date;
}

export interface TaxBreakdown {
  totalAmount: number;
  taxableAmount: number;
  taxAmount: number;
  taxRate: number;
  taxName: string;
  countryCode: string;
  currency: Currency;
  isInclusive: boolean;
  calculatedAt: Date;
}

export interface TaxReversal {
  originalTaxAmount: number;
  reversedAmount: number;
  refundTaxAmount: number;
  taxRate: number;
  countryCode: string;
  calculatedAt: Date;
}

export interface TaxReportEntry {
  date: Date;
  transactionId: string;
  transactionType: string;
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  taxRate: number;
  taxName: string;
  countryCode: string;
  currency: string;
}

export interface TaxReport {
  startDate: Date;
  endDate: Date;
  region: string | null;
  generatedAt: Date;
  summary: {
    totalGrossRevenue: number;
    totalTaxCollected: number;
    totalNetRevenue: number;
    transactionCount: number;
    refundCount: number;
    refundTaxAmount: number;
  };
  byRegion: Record<string, {
    countryCode: string;
    taxName: string;
    taxRate: number;
    grossRevenue: number;
    taxCollected: number;
    netRevenue: number;
    transactionCount: number;
  }>;
  transactions: TaxReportEntry[];
}

export class TaxCalculationError extends Error {
  constructor(
    message: string,
    public code: string,
    public countryCode?: string
  ) {
    super(message);
    this.name = 'TaxCalculationError';
  }
}

// ===========================================
// REGIONAL TAX RATES
// ===========================================

/**
 * Regional tax rates for African markets and other regions
 * Updated as of 2024
 */
const TAX_RATES: Record<string, { rate: number; name: string; isInclusive?: boolean }> = {
  // African Markets (Primary focus)
  'NG': { rate: 0.075, name: 'VAT', isInclusive: true },      // Nigeria 7.5%
  'GH': { rate: 0.15, name: 'VAT', isInclusive: true },       // Ghana 15%
  'KE': { rate: 0.16, name: 'VAT', isInclusive: true },       // Kenya 16%
  'ZA': { rate: 0.15, name: 'VAT', isInclusive: true },       // South Africa 15%
  'EG': { rate: 0.14, name: 'VAT', isInclusive: true },       // Egypt 14%
  'TZ': { rate: 0.18, name: 'VAT', isInclusive: true },       // Tanzania 18%
  'UG': { rate: 0.18, name: 'VAT', isInclusive: true },       // Uganda 18%
  'RW': { rate: 0.18, name: 'VAT', isInclusive: true },       // Rwanda 18%
  'ET': { rate: 0.15, name: 'VAT', isInclusive: true },       // Ethiopia 15%
  'CI': { rate: 0.18, name: 'VAT', isInclusive: true },       // Ivory Coast 18%
  'SN': { rate: 0.18, name: 'VAT', isInclusive: true },       // Senegal 18%
  'MA': { rate: 0.20, name: 'VAT', isInclusive: true },       // Morocco 20%

  // International Markets
  'US': { rate: 0.0, name: 'Sales Tax', isInclusive: false }, // US - varies by state (handled separately)
  'GB': { rate: 0.20, name: 'VAT', isInclusive: true },       // UK 20%
  'DE': { rate: 0.19, name: 'MwSt', isInclusive: true },      // Germany 19%
  'FR': { rate: 0.20, name: 'TVA', isInclusive: true },       // France 20%
  'AE': { rate: 0.05, name: 'VAT', isInclusive: true },       // UAE 5%
  'IN': { rate: 0.18, name: 'GST', isInclusive: true },       // India 18%
  'AU': { rate: 0.10, name: 'GST', isInclusive: true },       // Australia 10%
  'CA': { rate: 0.05, name: 'GST', isInclusive: false },      // Canada 5% (federal only)

  // Default fallback
  'default': { rate: 0.0, name: 'Tax', isInclusive: false }
};

// US State Tax Rates (for reference - ride-sharing specific)
const US_STATE_TAX_RATES: Record<string, { rate: number; name: string }> = {
  'CA': { rate: 0.0725, name: 'Sales Tax' },  // California
  'NY': { rate: 0.08, name: 'Sales Tax' },     // New York
  'TX': { rate: 0.0625, name: 'Sales Tax' },   // Texas
  'FL': { rate: 0.06, name: 'Sales Tax' },     // Florida
  'IL': { rate: 0.0625, name: 'Sales Tax' },   // Illinois
  'PA': { rate: 0.06, name: 'Sales Tax' },     // Pennsylvania
  'WA': { rate: 0.065, name: 'Sales Tax' },    // Washington
  // Add more states as needed
};

// ===========================================
// TAX SERVICE CLASS
// ===========================================

/**
 * TaxService handles tax calculations for the RideFlow platform
 * across multiple African and international regions.
 *
 * Features:
 * - Regional tax rate management
 * - Tax-inclusive and tax-exclusive calculations
 * - Refund tax reversal calculations
 * - Tax reporting and compliance
 */
class TaxService {
  private log = logger.child({ service: 'TaxService' });

  // ===========================================
  // TAX RATE RETRIEVAL
  // ===========================================

  /**
   * Get the tax rate for a specific region/country
   * @param countryCode ISO 3166-1 alpha-2 country code (e.g., 'NG', 'KE', 'ZA')
   * @param stateCode Optional state/province code for countries with varying rates (e.g., US states)
   * @returns TaxRate object with rate, name, and configuration
   */
  getTaxRateForRegion(countryCode: string, stateCode?: string): TaxRate {
    const normalizedCode = countryCode.toUpperCase();

    this.log.debug({ countryCode: normalizedCode, stateCode }, 'Getting tax rate for region');

    // Handle US state-specific taxes
    if (normalizedCode === 'US' && stateCode) {
      const stateRate = US_STATE_TAX_RATES[stateCode.toUpperCase()];
      if (stateRate) {
        return {
          rate: stateRate.rate,
          name: stateRate.name,
          countryCode: normalizedCode,
          isInclusive: false,
        };
      }
    }

    // Look up country rate
    const taxInfo = TAX_RATES[normalizedCode] || TAX_RATES['default'];

    return {
      rate: taxInfo.rate,
      name: taxInfo.name,
      countryCode: normalizedCode,
      isInclusive: taxInfo.isInclusive ?? false,
    };
  }

  /**
   * Check if a country code is supported
   */
  isRegionSupported(countryCode: string): boolean {
    return countryCode.toUpperCase() in TAX_RATES;
  }

  /**
   * Get all supported regions
   */
  getSupportedRegions(): Array<{ countryCode: string; rate: number; name: string }> {
    return Object.entries(TAX_RATES)
      .filter(([code]) => code !== 'default')
      .map(([code, info]) => ({
        countryCode: code,
        rate: info.rate,
        name: info.name,
      }));
  }

  // ===========================================
  // TAX CALCULATIONS
  // ===========================================

  /**
   * Calculate tax on a given amount (tax-exclusive calculation)
   * Use this when the amount does NOT include tax and you need to add tax
   *
   * @param amount The base amount before tax
   * @param countryCode ISO country code
   * @param currency Currency for the transaction
   * @returns TaxResult with gross, tax, and net amounts
   */
  calculateTax(
    amount: number,
    countryCode: string,
    currency: Currency = Currency.USD
  ): TaxResult {
    if (amount < 0) {
      throw new TaxCalculationError(
        'Amount cannot be negative',
        'INVALID_AMOUNT',
        countryCode
      );
    }

    const taxRate = this.getTaxRateForRegion(countryCode);
    const taxAmount = this.roundToCurrency(amount * taxRate.rate, currency);
    const grossAmount = this.roundToCurrency(amount + taxAmount, currency);

    const result: TaxResult = {
      grossAmount,
      taxAmount,
      netAmount: amount,
      taxRate: taxRate.rate,
      taxName: taxRate.name,
      countryCode: taxRate.countryCode,
      currency,
      calculatedAt: new Date(),
    };

    this.log.info({
      amount,
      countryCode,
      taxRate: taxRate.rate,
      taxAmount,
      grossAmount,
    }, 'Tax calculated (exclusive)');

    return result;
  }

  /**
   * Calculate tax from a tax-inclusive amount
   * Use this when the amount ALREADY includes tax and you need to extract it
   *
   * This is common for African markets where prices are typically displayed
   * with VAT already included.
   *
   * @param totalAmount The total amount including tax
   * @param countryCode ISO country code
   * @param currency Currency for the transaction
   * @returns TaxBreakdown with extracted tax information
   */
  calculateTaxInclusive(
    totalAmount: number,
    countryCode: string,
    currency: Currency = Currency.USD
  ): TaxBreakdown {
    if (totalAmount < 0) {
      throw new TaxCalculationError(
        'Total amount cannot be negative',
        'INVALID_AMOUNT',
        countryCode
      );
    }

    const taxRate = this.getTaxRateForRegion(countryCode);

    // For inclusive tax: taxAmount = totalAmount - (totalAmount / (1 + rate))
    // Or equivalently: taxAmount = totalAmount * (rate / (1 + rate))
    const taxableAmount = this.roundToCurrency(
      totalAmount / (1 + taxRate.rate),
      currency
    );
    const taxAmount = this.roundToCurrency(totalAmount - taxableAmount, currency);

    const result: TaxBreakdown = {
      totalAmount,
      taxableAmount,
      taxAmount,
      taxRate: taxRate.rate,
      taxName: taxRate.name,
      countryCode: taxRate.countryCode,
      currency,
      isInclusive: true,
      calculatedAt: new Date(),
    };

    this.log.info({
      totalAmount,
      countryCode,
      taxRate: taxRate.rate,
      taxAmount,
      taxableAmount,
    }, 'Tax calculated (inclusive)');

    return result;
  }

  /**
   * Reverse tax calculation for refunds
   * Calculates how much tax should be refunded based on the refund amount
   *
   * @param taxAmount The original tax amount from the transaction
   * @param refundAmount The amount being refunded (can be partial)
   * @param originalAmount The original transaction amount (before or after tax depending on context)
   * @param countryCode ISO country code
   * @returns TaxReversal with refund tax details
   */
  reverseTax(
    taxAmount: number,
    refundAmount: number,
    originalAmount: number,
    countryCode: string
  ): TaxReversal {
    if (taxAmount < 0 || refundAmount < 0 || originalAmount <= 0) {
      throw new TaxCalculationError(
        'Invalid amounts for tax reversal',
        'INVALID_AMOUNT',
        countryCode
      );
    }

    if (refundAmount > originalAmount) {
      throw new TaxCalculationError(
        'Refund amount cannot exceed original amount',
        'REFUND_EXCEEDS_ORIGINAL',
        countryCode
      );
    }

    const taxRate = this.getTaxRateForRegion(countryCode);

    // Calculate proportional tax refund
    const refundRatio = refundAmount / originalAmount;
    const refundTaxAmount = this.roundToCurrency(taxAmount * refundRatio, Currency.USD);

    const result: TaxReversal = {
      originalTaxAmount: taxAmount,
      reversedAmount: refundAmount,
      refundTaxAmount,
      taxRate: taxRate.rate,
      countryCode: taxRate.countryCode,
      calculatedAt: new Date(),
    };

    this.log.info({
      originalTaxAmount: taxAmount,
      refundAmount,
      refundTaxAmount,
      countryCode,
    }, 'Tax reversal calculated');

    return result;
  }

  // ===========================================
  // TAX REPORTING
  // ===========================================

  /**
   * Generate a tax report for a given period
   * Used for tax compliance and reporting to authorities
   *
   * @param startDate Start of the reporting period
   * @param endDate End of the reporting period
   * @param region Optional filter by region/country code
   * @returns TaxReport with summary and detailed transactions
   */
  async generateTaxReport(
    startDate: Date,
    endDate: Date,
    region?: string
  ): Promise<TaxReport> {
    this.log.info({ startDate, endDate, region }, 'Generating tax report');

    // Build query filters
    const where: any = {
      created_at: {
        gte: startDate,
        lte: endDate,
      },
      tax_amount: {
        not: null,
      },
    };

    if (region) {
      where.tax_region = region.toUpperCase();
    }

    // Fetch transactions with tax data
    const transactions = await prisma.transaction.findMany({
      where,
      orderBy: { created_at: 'asc' },
      select: {
        id: true,
        type: true,
        amount: true,
        tax_amount: true,
        tax_rate: true,
        tax_region: true,
        currency: true,
        created_at: true,
        status: true,
      },
    });

    // Initialize report structure
    const summary = {
      totalGrossRevenue: 0,
      totalTaxCollected: 0,
      totalNetRevenue: 0,
      transactionCount: 0,
      refundCount: 0,
      refundTaxAmount: 0,
    };

    const byRegion: Record<string, {
      countryCode: string;
      taxName: string;
      taxRate: number;
      grossRevenue: number;
      taxCollected: number;
      netRevenue: number;
      transactionCount: number;
    }> = {};

    const reportEntries: TaxReportEntry[] = [];

    // Process each transaction
    for (const tx of transactions) {
      const amount = Number(tx.amount);
      const taxAmount = Number(tx.tax_amount || 0);
      const taxRate = Number(tx.tax_rate || 0);
      const netAmount = amount - taxAmount;
      const regionCode = tx.tax_region || 'UNKNOWN';

      // Handle refunds
      if (tx.type === 'refund') {
        summary.refundCount++;
        summary.refundTaxAmount += taxAmount;
        summary.totalTaxCollected -= taxAmount;
        summary.totalGrossRevenue -= amount;
        summary.totalNetRevenue -= netAmount;
      } else {
        summary.transactionCount++;
        summary.totalTaxCollected += taxAmount;
        summary.totalGrossRevenue += amount;
        summary.totalNetRevenue += netAmount;
      }

      // Aggregate by region
      if (!byRegion[regionCode]) {
        const taxInfo = this.getTaxRateForRegion(regionCode);
        byRegion[regionCode] = {
          countryCode: regionCode,
          taxName: taxInfo.name,
          taxRate: taxInfo.rate,
          grossRevenue: 0,
          taxCollected: 0,
          netRevenue: 0,
          transactionCount: 0,
        };
      }

      const regionData = byRegion[regionCode];
      if (tx.type === 'refund') {
        regionData.grossRevenue -= amount;
        regionData.taxCollected -= taxAmount;
        regionData.netRevenue -= netAmount;
      } else {
        regionData.grossRevenue += amount;
        regionData.taxCollected += taxAmount;
        regionData.netRevenue += netAmount;
        regionData.transactionCount++;
      }

      // Add to detailed entries
      reportEntries.push({
        date: tx.created_at,
        transactionId: tx.id,
        transactionType: tx.type,
        grossAmount: amount,
        taxAmount,
        netAmount,
        taxRate,
        taxName: this.getTaxRateForRegion(regionCode).name,
        countryCode: regionCode,
        currency: tx.currency,
      });
    }

    const report: TaxReport = {
      startDate,
      endDate,
      region: region || null,
      generatedAt: new Date(),
      summary,
      byRegion,
      transactions: reportEntries,
    };

    this.log.info({
      startDate,
      endDate,
      region,
      transactionCount: summary.transactionCount,
      totalTaxCollected: summary.totalTaxCollected,
    }, 'Tax report generated');

    return report;
  }

  // ===========================================
  // HELPER METHODS
  // ===========================================

  /**
   * Round amount to appropriate decimal places for the currency
   * Most currencies use 2 decimal places, but some use 0 or 3
   */
  private roundToCurrency(amount: number, currency: Currency): number {
    // Currencies with 0 decimal places
    const zeroDecimalCurrencies = ['KES', 'UGX', 'TZS', 'RWF'];

    // Most currencies use 2 decimal places
    const decimalPlaces = zeroDecimalCurrencies.includes(currency) ? 0 : 2;

    return Number(amount.toFixed(decimalPlaces));
  }

  /**
   * Format tax amount for display
   */
  formatTaxAmount(amount: number, currency: Currency): string {
    const currencySymbols: Record<string, string> = {
      'USD': '$',
      'EUR': '\u20AC',
      'GBP': '\u00A3',
      'NGN': '\u20A6',
      'GHS': 'GH\u20B5',
      'KES': 'KSh',
      'ZAR': 'R',
      'CAD': 'CA$',
      'AUD': 'A$',
    };

    const symbol = currencySymbols[currency] || currency + ' ';
    return `${symbol}${amount.toFixed(2)}`;
  }

  /**
   * Calculate tax for a payment transaction
   * Convenience method that determines whether to use inclusive or exclusive calculation
   * based on the region's tax configuration
   */
  calculateTransactionTax(
    amount: number,
    countryCode: string,
    currency: Currency = Currency.USD,
    isAmountInclusive?: boolean
  ): TaxBreakdown {
    const taxRate = this.getTaxRateForRegion(countryCode);

    // Use region's default if not specified
    const useInclusive = isAmountInclusive ?? taxRate.isInclusive;

    if (useInclusive) {
      return this.calculateTaxInclusive(amount, countryCode, currency);
    }

    // Convert exclusive calculation to breakdown format
    const exclusiveResult = this.calculateTax(amount, countryCode, currency);
    return {
      totalAmount: exclusiveResult.grossAmount,
      taxableAmount: exclusiveResult.netAmount,
      taxAmount: exclusiveResult.taxAmount,
      taxRate: exclusiveResult.taxRate,
      taxName: exclusiveResult.taxName,
      countryCode: exclusiveResult.countryCode,
      currency,
      isInclusive: false,
      calculatedAt: exclusiveResult.calculatedAt,
    };
  }

  /**
   * Validate that a country code is properly formatted
   */
  validateCountryCode(countryCode: string): boolean {
    if (!countryCode || typeof countryCode !== 'string') {
      return false;
    }
    // ISO 3166-1 alpha-2 codes are exactly 2 uppercase letters
    return /^[A-Z]{2}$/.test(countryCode.toUpperCase());
  }
}

// Export singleton instance
export const taxService = new TaxService();

// Export class for testing
export { TaxService };
