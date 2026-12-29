import React from 'react';

export interface StorePreviewProfile {
  name: string;
  description: string;
  logoUrl: string;
  openingTime: string;
  closingTime: string;
  isOpen: boolean;
}

interface StorePreviewProps {
  profile: StorePreviewProfile;
  onBack: () => void;
}

export const StorePreview: React.FC<StorePreviewProps> = ({
  profile,
  onBack,
}) => {
  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-white border-b px-6 py-4">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <h1 className="text-xl font-bold text-slate-900">
            MSU Pakawit
          </h1>

          <button
            onClick={onBack}
            className="px-4 py-2 rounded-md border text-sm font-medium hover:bg-slate-50"
          >
            Back to Editor
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-white rounded-xl shadow-sm border p-8">
          <div className="flex flex-col items-center text-center gap-4">
            {profile.logoUrl && (
              <img
                src={profile.logoUrl}
                alt={`${profile.name} logo`}
                className="w-28 h-28 object-contain rounded-lg"
              />
            )}

            <h2 className="text-3xl font-bold text-slate-900">
              {profile.name}
            </h2>

            <p className="text-slate-600">
              {profile.description || 'No store description available.'}
            </p>

            <span
              className={`px-4 py-1 rounded-full text-sm font-semibold ${
                profile.isOpen
                  ? 'bg-green-100 text-green-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {profile.isOpen ? 'Open' : 'Closed'}
            </span>
          </div>

          <div className="border-t mt-8 pt-6">
            <h3 className="font-semibold text-lg mb-3">
              Store Information
            </h3>

            <p className="text-sm text-slate-600">
              Operating Hours
            </p>

            <p className="font-medium">
              {profile.openingTime} – {profile.closingTime}
            </p>
          </div>

          <div className="mt-8 p-4 bg-blue-50 rounded-lg text-center">
            <p className="text-sm text-blue-800">
              This is a preview of your virtual store.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};