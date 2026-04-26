export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Driver Privacy Policy</h1>

        <div className="bg-white shadow rounded-lg p-6 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">1. Information We Collect</h2>
            <p className="text-gray-600">
              We collect your personal information (name, email, phone), driver documentation
              (license, registration, insurance), vehicle information, location data during
              active trips, and earnings/payment information.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">2. How We Use Your Information</h2>
            <p className="text-gray-600">
              We use your information to match you with riders, process payments, verify your
              identity and qualifications, provide support, ensure safety, and improve our
              platform services.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">3. Location Data</h2>
            <p className="text-gray-600">
              We collect location data when you are online and available for rides. This is
              essential for matching you with nearby riders and providing navigation. You
              control when to go online/offline.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">4. Information Sharing</h2>
            <p className="text-gray-600">
              We share your first name, photo, vehicle information, and rating with riders
              for trip matching. We share payment information with financial processors.
              We may share data with law enforcement when legally required.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">5. Data Security</h2>
            <p className="text-gray-600">
              We implement industry-standard security measures including encryption and
              secure servers. Your documents are stored securely with access limited to
              authorized personnel for verification purposes.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">6. Your Rights</h2>
            <p className="text-gray-600">
              You can access and update your personal information through the app. You may
              request data deletion, though we retain certain records for legal and business
              purposes. Contact us to exercise your rights.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">7. Data Retention</h2>
            <p className="text-gray-600">
              We retain your information while your account is active and for a period after
              deactivation for legal, tax, and business purposes. Trip records are retained
              as required by transportation regulations.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">8. Contact Us</h2>
            <p className="text-gray-600">
              For privacy-related questions, please contact us at privacy@rideflow.com.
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
