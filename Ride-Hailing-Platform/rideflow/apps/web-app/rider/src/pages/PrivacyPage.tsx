export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Privacy Policy</h1>

        <div className="bg-white shadow rounded-lg p-6 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">1. Information We Collect</h2>
            <p className="text-gray-600">
              We collect information you provide directly, including your name, email, phone number,
              and payment information. We also collect location data, device information, and usage
              data to provide and improve our services.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">2. How We Use Your Information</h2>
            <p className="text-gray-600">
              We use your information to provide transportation services, process payments,
              communicate with you, ensure safety, and improve our platform. We may also use
              data for analytics and to personalize your experience.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">3. Information Sharing</h2>
            <p className="text-gray-600">
              We share your information with drivers to facilitate rides, with payment processors
              to handle transactions, and with service providers who assist our operations. We may
              also share information when required by law.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">4. Data Security</h2>
            <p className="text-gray-600">
              We implement industry-standard security measures to protect your personal information.
              This includes encryption, secure servers, and regular security assessments. However,
              no method of transmission over the Internet is 100% secure.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">5. Your Rights</h2>
            <p className="text-gray-600">
              You have the right to access, correct, or delete your personal information. You can
              update your account settings or contact us to exercise these rights. You may also
              opt out of marketing communications.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">6. Location Data</h2>
            <p className="text-gray-600">
              We collect location data to provide ride services, estimate fares, and ensure safety.
              You can control location permissions through your device settings, but this may affect
              service functionality.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">7. Data Retention</h2>
            <p className="text-gray-600">
              We retain your information for as long as your account is active or as needed to
              provide services. We may retain certain information for legal compliance, dispute
              resolution, or enforcement of our agreements.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">8. Contact Us</h2>
            <p className="text-gray-600">
              For questions about this Privacy Policy or your personal data, please contact us
              at privacy@rideflow.com.
            </p>
          </section>
        </div>

        <p className="mt-6 text-center text-sm text-gray-500">
          Last updated: December 2024
        </p>
      </div>
    </div>
  );
}
