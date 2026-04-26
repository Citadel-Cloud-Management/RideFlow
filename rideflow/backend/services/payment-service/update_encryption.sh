#!/bin/bash

# Script to integrate encryption into payment services

echo "Integrating payment token encryption..."

# 1. Update paymentService.ts
echo "Updating paymentService.ts..."
cd src/services

# Add import if not present
if ! grep -q "paymentCrypto" paymentService.ts; then
  sed -i "/import { PaymentProvider as PrismaPaymentProvider } from '@prisma\/client';/a import { paymentCrypto } from '../utils/encryption';" paymentService.ts
fi

# Replace the addPaymentMethod implementation
sed -i '/\/\/ Add payment method/,/^  }$/{
  /\/\/ Add payment method/!{
    /^  }$/!d
  }
}' paymentService.ts

sed -i '/\/\/ Add payment method/a\
  async addPaymentMethod(params: {\
    userId: string;\
    type: '"'"'card'"'"' | '"'"'bank_account'"'"';\
    token: string;\
    provider: string;\
    lastFour?: string;\
    brand?: string;\
    expMonth?: number;\
    expYear?: number;\
    bankName?: string;\
    accountNumber?: string;\
    isDefault?: boolean;\
  }) {\
    try {\
      \/\/ Encrypt the payment token before storing (PCI DSS compliance)\
      const encryptedToken = paymentCrypto.encrypt(params.token);\
\
      logger.info(\
        {\
          userId: params.userId,\
          provider: params.provider,\
          tokenMasked: paymentCrypto.mask(params.token)\
        },\
        '"'"'Adding encrypted payment method'"'"'\
      );\
\
      \/\/ If setting as default, unset other defaults\
      if (params.isDefault) {\
        await prisma.paymentMethod.updateMany({\
          where: { user_id: params.userId },\
          data: { is_default: false },\
        });\
      }\
\
      const method = await prisma.paymentMethod.create({\
        data: {\
          user_id: params.userId,\
          type: params.type,\
          provider_token: encryptedToken, \/\/ Store encrypted token\
          provider: params.provider as PrismaPaymentProvider,\
          last_four: params.lastFour,\
          brand: params.brand,\
          exp_month: params.expMonth,\
          exp_year: params.expYear,\
          bank_name: params.bankName,\
          is_default: params.isDefault ?? false,\
        },\
      });\
\
      logger.info(\
        {\
          methodId: method.id,\
          userId: params.userId\
        },\
        '"'"'Payment method added successfully with encryption'"'"'\
      );\
\
      return {\
        id: method.id,\
        type: method.type,\
        lastFour: method.last_four,\
        brand: method.brand,\
        isDefault: method.is_default,\
      };\
    } catch (error) {\
      logger.error(\
        {\
          error,\
          userId: params.userId,\
          provider: params.provider\
        },\
        '"'"'Failed to add payment method - encryption error'"'"'\
      );\
      throw new Error('"'"'Failed to securely store payment method'"'"');\
    }\
  }' paymentService.ts

echo "Encryption integration complete!"
