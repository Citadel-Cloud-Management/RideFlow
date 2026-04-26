import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { driverService, Vehicle } from '../services/driverService';
import toast from 'react-hot-toast';

const VEHICLE_TYPES = [
  { value: 'economy', label: 'Economy', description: 'Standard sedan, comfortable for 4 passengers' },
  { value: 'comfort', label: 'Comfort', description: 'Premium sedan with extra legroom' },
  { value: 'premium', label: 'Premium', description: 'Luxury vehicle, high-end experience' },
  { value: 'suv', label: 'SUV', description: 'Spacious SUV for up to 6 passengers' },
  { value: 'xl', label: 'XL', description: 'Large vehicle for 6+ passengers' },
];

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 20 }, (_, i) => CURRENT_YEAR - i);

const VEHICLE_MAKES = [
  'Toyota', 'Honda', 'Nissan', 'Mercedes-Benz', 'BMW', 'Audi', 'Lexus', 'Hyundai',
  'Kia', 'Volkswagen', 'Ford', 'Chevrolet', 'Mazda', 'Peugeot', 'Other'
];

const COLORS = [
  'Black', 'White', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Brown', 'Yellow', 'Other'
];

export default function VehiclePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    make: '',
    model: '',
    year: CURRENT_YEAR,
    color: '',
    licensePlate: '',
    type: 'economy' as Vehicle['type'],
  });

  const [isEditing, setIsEditing] = useState(false);

  const { data: vehicle, isLoading } = useQuery({
    queryKey: ['vehicle'],
    queryFn: () => driverService.getVehicle(),
    onSuccess: (data) => {
      if (data) {
        setFormData({
          make: data.make,
          model: data.model,
          year: data.year,
          color: data.color,
          licensePlate: data.licensePlate,
          type: data.type,
        });
      } else {
        setIsEditing(true);
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: Partial<Vehicle>) => driverService.updateVehicle(data),
    onSuccess: () => {
      toast.success('Vehicle information updated successfully');
      queryClient.invalidateQueries({ queryKey: ['vehicle'] });
      setIsEditing(false);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to update vehicle information');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Validation
    if (!formData.make || !formData.model || !formData.color || !formData.licensePlate) {
      toast.error('Please fill in all required fields');
      return;
    }

    updateMutation.mutate(formData);
  };

  const handleChange = (field: keyof typeof formData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center py-4">
            <button
              onClick={() => navigate('/')}
              className="mr-4 p-2 rounded-full hover:bg-gray-100"
            >
              <svg className="w-6 h-6 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <h1 className="text-xl font-semibold text-gray-900">Vehicle Information</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Vehicle Details Card */}
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-lg font-semibold text-gray-900">Vehicle Details</h2>
              {!isEditing && vehicle && (
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="px-4 py-2 text-sm font-medium text-green-600 hover:text-green-700"
                >
                  Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Make */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Make <span className="text-red-500">*</span>
                </label>
                {isEditing ? (
                  <select
                    value={formData.make}
                    onChange={(e) => handleChange('make', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                    required
                  >
                    <option value="">Select make</option>
                    {VEHICLE_MAKES.map((make) => (
                      <option key={make} value={make}>
                        {make}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-gray-900">{formData.make || '-'}</p>
                )}
              </div>

              {/* Model */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Model <span className="text-red-500">*</span>
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.model}
                    onChange={(e) => handleChange('model', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                    placeholder="e.g., Camry"
                    required
                  />
                ) : (
                  <p className="text-gray-900">{formData.model || '-'}</p>
                )}
              </div>

              {/* Year */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Year <span className="text-red-500">*</span>
                </label>
                {isEditing ? (
                  <select
                    value={formData.year}
                    onChange={(e) => handleChange('year', parseInt(e.target.value))}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                    required
                  >
                    {YEARS.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-gray-900">{formData.year || '-'}</p>
                )}
              </div>

              {/* Color */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Color <span className="text-red-500">*</span>
                </label>
                {isEditing ? (
                  <select
                    value={formData.color}
                    onChange={(e) => handleChange('color', e.target.value)}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent"
                    required
                  >
                    <option value="">Select color</option>
                    {COLORS.map((color) => (
                      <option key={color} value={color}>
                        {color}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-gray-900">{formData.color || '-'}</p>
                )}
              </div>

              {/* License Plate */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  License Plate <span className="text-red-500">*</span>
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.licensePlate}
                    onChange={(e) => handleChange('licensePlate', e.target.value.toUpperCase())}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent uppercase"
                    placeholder="e.g., ABC-123-XY"
                    required
                  />
                ) : (
                  <p className="text-gray-900 font-mono">{formData.licensePlate || '-'}</p>
                )}
              </div>
            </div>
          </div>

          {/* Vehicle Type Card */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Vehicle Type</h2>
            <p className="text-sm text-gray-600 mb-4">
              Select the category that best describes your vehicle. This affects the ride types you can accept.
            </p>

            {isEditing ? (
              <div className="space-y-3">
                {VEHICLE_TYPES.map((type) => (
                  <label
                    key={type.value}
                    className={`flex items-start p-4 border-2 rounded-lg cursor-pointer transition-colors ${
                      formData.type === type.value
                        ? 'border-green-600 bg-green-50'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="vehicleType"
                      value={type.value}
                      checked={formData.type === type.value}
                      onChange={(e) => handleChange('type', e.target.value as Vehicle['type'])}
                      className="mt-1 h-4 w-4 text-green-600 focus:ring-green-500"
                    />
                    <div className="ml-3">
                      <p className="text-sm font-medium text-gray-900">{type.label}</p>
                      <p className="text-xs text-gray-500 mt-1">{type.description}</p>
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="p-4 bg-gray-50 rounded-lg">
                <p className="text-sm font-medium text-gray-900">
                  {VEHICLE_TYPES.find((t) => t.value === formData.type)?.label || '-'}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {VEHICLE_TYPES.find((t) => t.value === formData.type)?.description || '-'}
                </p>
              </div>
            )}
          </div>

          {/* Vehicle Photos Card */}
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Vehicle Photos</h2>
            <p className="text-sm text-gray-600 mb-4">
              Upload clear photos of your vehicle from different angles. This helps passengers identify your car.
            </p>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="aspect-square bg-gray-100 rounded-lg border-2 border-dashed border-gray-300 flex items-center justify-center cursor-pointer hover:border-gray-400 transition-colors"
                >
                  <div className="text-center">
                    <svg
                      className="mx-auto h-8 w-8 text-gray-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 4v16m8-8H4"
                      />
                    </svg>
                    <p className="mt-1 text-xs text-gray-500">Add photo</p>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-gray-500 mt-4">
              Recommended: Front, back, left side, and right side views
            </p>
          </div>

          {/* Action Buttons */}
          {isEditing && (
            <div className="flex justify-end gap-4">
              {vehicle && (
                <button
                  type="button"
                  onClick={() => {
                    if (vehicle) {
                      setFormData({
                        make: vehicle.make,
                        model: vehicle.model,
                        year: vehicle.year,
                        color: vehicle.color,
                        licensePlate: vehicle.licensePlate,
                        type: vehicle.type,
                      });
                    }
                    setIsEditing(false);
                  }}
                  className="px-6 py-3 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="px-6 py-3 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {updateMutation.isPending ? (
                  <span className="flex items-center">
                    <svg
                      className="animate-spin -ml-1 mr-2 h-4 w-4 text-white"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      />
                    </svg>
                    Saving...
                  </span>
                ) : (
                  'Save Changes'
                )}
              </button>
            </div>
          )}
        </form>

        {/* Help Section */}
        <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h3 className="text-sm font-semibold text-blue-900 mb-2">Vehicle Requirements</h3>
          <ul className="text-sm text-blue-800 space-y-1 list-disc list-inside">
            <li>Vehicle must be 2015 or newer (for most categories)</li>
            <li>Must be in good working condition</li>
            <li>Regular maintenance and cleanliness required</li>
            <li>Must have valid insurance and registration</li>
            <li>Air conditioning is required for Comfort and Premium categories</li>
          </ul>
        </div>
      </main>
    </div>
  );
}
