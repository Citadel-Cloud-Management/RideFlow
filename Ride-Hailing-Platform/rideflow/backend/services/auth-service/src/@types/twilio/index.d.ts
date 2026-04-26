// Type declarations for twilio
declare module 'twilio' {
  interface TwilioClient {
    verify: {
      v2: {
        services(serviceSid: string): {
          verifications: {
            create(options: { to: string; channel: string }): Promise<{ status: string; sid: string }>;
          };
          verificationChecks: {
            create(options: { to: string; code: string }): Promise<{ status: string; valid: boolean }>;
          };
        };
      };
    };
  }

  function Twilio(accountSid: string, authToken: string): TwilioClient;
  export = Twilio;
}
