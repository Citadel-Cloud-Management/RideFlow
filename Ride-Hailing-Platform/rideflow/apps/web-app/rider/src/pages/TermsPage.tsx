export default function TermsPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Terms of Service</h1>

        <div className="bg-white shadow rounded-lg p-6 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">1. Acceptance of Terms</h2>
            <p className="text-gray-600">
              By accessing and using RideFlow's services, you agree to be bound by these Terms of Service.
              If you do not agree to these terms, please do not use our services.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">2. Description of Services</h2>
            <p className="text-gray-600">
              RideFlow provides a platform connecting riders with drivers for transportation services.
              We facilitate the booking, payment, and communication between parties but are not a
              transportation provider ourselves.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">3. User Accounts</h2>
            <p className="text-gray-600">
              You must create an account to use our services. You are responsible for maintaining
              the confidentiality of your account credentials and for all activities under your account.
              You must provide accurate and complete information during registration.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">4. User Conduct</h2>
            <p className="text-gray-600">
              You agree to use our services lawfully and respectfully. You must not engage in
              fraudulent activities, harassment, or any behavior that violates applicable laws
              or infringes on the rights of others.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">5. Payments and Fees</h2>
            <p className="text-gray-600">
              Fares are calculated based on distance, time, and demand. You agree to pay all
              charges incurred through your account. Cancellation fees may apply according to
              our cancellation policy.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">6. Limitation of Liability</h2>
            <p className="text-gray-600">
              RideFlow provides services "as is" without warranties. We are not liable for any
              indirect, incidental, or consequential damages arising from your use of our services.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">7. Changes to Terms</h2>
            <p className="text-gray-600">
              We reserve the right to modify these terms at any time. Continued use of our
              services after changes constitutes acceptance of the modified terms.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">8. Contact</h2>
            <p className="text-gray-600">
              For questions about these Terms of Service, please contact us at legal@rideflow.com.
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
