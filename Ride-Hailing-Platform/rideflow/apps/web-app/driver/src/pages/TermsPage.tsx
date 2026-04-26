export default function TermsPage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Driver Agreement</h1>

        <div className="bg-white shadow rounded-lg p-6 space-y-6">
          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">1. Driver Partnership</h2>
            <p className="text-gray-600">
              As a RideFlow driver partner, you operate as an independent contractor. You are not
              an employee of RideFlow. You maintain control over your schedule, vehicles, and
              business operations.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">2. Requirements</h2>
            <p className="text-gray-600">
              You must maintain a valid driver's license, vehicle registration, and insurance
              as required by law. Your vehicle must meet our safety and quality standards.
              Background checks and document verification are required.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">3. Service Standards</h2>
            <p className="text-gray-600">
              You agree to provide professional, courteous service to all riders. You must
              follow all traffic laws and safety regulations. Discrimination against riders
              is strictly prohibited.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">4. Earnings and Payments</h2>
            <p className="text-gray-600">
              You will receive a percentage of each fare as outlined in the driver payment
              schedule. Payments are processed weekly to your registered bank account.
              RideFlow deducts its service fee from each transaction.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">5. Ratings and Performance</h2>
            <p className="text-gray-600">
              Riders may rate your service after each trip. Maintaining a minimum rating
              is required to remain active on the platform. Low ratings may result in
              temporary or permanent deactivation.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">6. Insurance and Liability</h2>
            <p className="text-gray-600">
              You must maintain personal auto insurance that covers rideshare activities.
              RideFlow provides supplemental coverage during active trips as detailed in
              our insurance policy documentation.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">7. Deactivation</h2>
            <p className="text-gray-600">
              RideFlow may deactivate your account for violations of this agreement, safety
              concerns, fraud, or other policy violations. You may deactivate your account
              at any time.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-gray-900 mb-3">8. Contact</h2>
            <p className="text-gray-600">
              For questions about this Driver Agreement, please contact us at driver-support@rideflow.com.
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
