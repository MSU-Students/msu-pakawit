import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './modules/offline/db';
import { cleanupLocalStorage } from './modules/offline/cleanup';
import { syncEngine } from './modules/offline/syncEngine';
import { Navbar } from './modules/shared/Navbar';
import { OfflineBanner } from './modules/shared/OfflineBanner';
import { StoreCatalog } from './modules/storefront/StoreCatalog';
import { StoreBuilder } from './modules/storefront/StoreBuilder';
import { StorePreview } from './modules/storefront/StorePreview';
import type { StorePreviewProfile } from './modules/storefront/StorePreview';
import { ErrandFeed } from './modules/dispatch/ErrandFeed';
import { AcademicScheduleGuard } from './modules/guardrails/AcademicScheduleGuard';
import { OTPVerificationModal } from './modules/guardrails/OTPVerificationModal';
import { Card } from './modules/shared/Card';
import { Badge } from './modules/shared/Badge';
import { Button } from './modules/shared/Button';
import { SignIn } from './modules/auth/SignIn';
import { ProfileImageSettings } from './modules/users/ProfileImageSettings';
import { UserProfile } from './modules/users/UserProfile';
import { MerchantProfileSettings } from './modules/users/MerchantProfileSettings';
import { isCourierLockedBySchedule } from './modules/guardrails/scheduleValidator';
import type { ErrandTask } from './modules/dispatch/types';
import type { ScheduleBlock } from './modules/guardrails/types';
import type { OrderSubmission, ProductItem, VirtualStore } from './modules/storefront/types';

// Mock seed data for Sprint 0 inception showcase
const mockStore: VirtualStore = {
  id: 'store-commercial-center-01',
  name: 'Amina\'s Campus Supplies & Snacks',
  hostName: 'Nor-Asiah Ampuan',
  hostStudentId: '2023-01429',
  vendorOrigin: 'Commercial Center (Off-Campus)',
  defaultConvenienceFee: 35.0,
  markupPercentage: 10,
  rating: 4.9,
  isOpen: true,
};

const mockProducts: ProductItem[] = [
  {
    id: 'prod-yellow-pad',
    storeId: 'store-commercial-center-01',
    name: 'Yellow Pad Paper (80 leaves)',
    category: 'School Supplies',
    basePrice: 45.0,
    markupPrice: 49.5,
    isAvailable: true,
  },
  {
    id: 'prod-pilot-g2',
    storeId: 'store-commercial-center-01',
    name: 'Pilot G2 Gel Pen 0.5 Black',
    category: 'School Supplies',
    basePrice: 65.0,
    markupPrice: 71.5,
    isAvailable: true,
  },
  {
    id: 'prod-pater-chicken',
    storeId: 'store-commercial-center-01',
    name: 'Traditional Chicken Pater (Spicy Palapa)',
    category: 'Campus Food',
    basePrice: 50.0,
    markupPrice: 55.0,
    isAvailable: true,
  },
  {
    id: 'prod-usb-otg',
    storeId: 'store-commercial-center-01',
    name: 'USB Type-C OTG Flash Drive 32GB',
    category: 'Electronics',
    basePrice: 220.0,
    markupPrice: 242.0,
    isAvailable: true,
  },
];

const mockSchedules: ScheduleBlock[] = [
  {
    id: 'sched-1',
    courseCode: 'CS121',
    courseTitle: 'Data Structures and Algorithms',
    dayOfWeek: 1, // Monday
    startTime: '08:30',
    endTime: '10:00',
    room: 'CS Lab 2 (Science Complex)',
  },
  {
    id: 'sched-2',
    courseCode: 'MATH54',
    courseTitle: 'Discrete Mathematics',
    dayOfWeek: 1, // Monday
    startTime: '13:00',
    endTime: '14:30',
    room: 'Kasadpan Hall Rm 302',
  },
  {
    id: 'sched-3',
    courseCode: 'PHYS11',
    courseTitle: 'General Physics I',
    dayOfWeek: 3, // Wednesday
    startTime: '10:00',
    endTime: '12:00',
    room: 'Science Complex Rm 104',
  },
];

const LOCAL_DEMO_PROFILE_ID = 'local-demo-profile';

export const App: React.FC = () => {
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    window.localStorage.getItem('accessToken'),
  );
  const [activeTab, setActiveTab] = useState('storefront');
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  const [previewProfile] = useState<StorePreviewProfile | null>(() => {
  try {
    const saved = window.localStorage.getItem('msuPakawitStorePreview');
    return saved ? JSON.parse(saved) as StorePreviewProfile : null;
  } catch {
    return null;
  }
});
  const [isSimulatedOffline, setIsSimulatedOffline] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [activeOtpModalErrandId, setActiveOtpModalErrandId] = useState<string | null>(null);
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const [profileImageLoadError, setProfileImageLoadError] = useState<string | null>(null);
  const [reconciliationNotice, setReconciliationNotice] = useState<string | null>(null);

  // Live Query Dexie IndexedDB sync queue
  const syncQueueItems = useLiveQuery(() => db.syncQueue.toArray()) || [];
  const pendingSyncQueue = syncQueueItems.filter((item) => item.status === 'PENDING' || item.status === 'FAILED');

  useEffect(() => {
    let isMounted = true;

    void cleanupLocalStorage()
      .then((report) => {
        if (report.level !== 'normal') {
          console.warn(`Local storage cleanup ran at ${report.level} quota level.`, report);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to clean up local storage on startup', error);
      });

    void db.getProfileImage(LOCAL_DEMO_PROFILE_ID)
      .then((image) => {
        if (isMounted) setProfileImage(image);
      })
      .catch((error: unknown) => {
        console.error('Failed to load the local demo profile image', error);
        if (isMounted) {
          setProfileImageLoadError('Could not load the saved profile image from this browser.');
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Simulated live tasks state
  const [tasks, setTasks] = useState<ErrandTask[]>([
    {
      id: 'ERR-1001',
      storeName: 'Amina\'s Campus Supplies',
      vendorOrigin: 'Commercial Center',
      dropZone: 'Science Complex Drop Hub',
      itemCount: 2,
      totalAmount: 156.0,
      convenienceFee: 35.0,
      status: 'PENDING',
      buyerName: 'Jamal M. (CS Student)',
      createdAt: Date.now() - 1000 * 60 * 15,
    },
    {
      id: 'ERR-1002',
      storeName: 'Amina\'s Campus Supplies',
      vendorOrigin: 'Commercial Center',
      dropZone: 'Kasadpan Hall Runner Point',
      itemCount: 1,
      totalAmount: 90.0,
      convenienceFee: 35.0,
      status: 'DELIVERING',
      buyerName: 'Fatima S. (Bio Student)',
      createdAt: Date.now() - 1000 * 60 * 30,
    },
  ]);

  // Check schedule lock
  const isLocked = isCourierLockedBySchedule(mockSchedules).isLocked;

  useEffect(() => {
    syncEngine.initAutoSync();
    return () => syncEngine.cleanup();
  }, []);

  useEffect(() => {
  const handlePopState = () => {
    setCurrentPath(window.location.pathname);
  };

  window.addEventListener('popstate', handlePopState);

  return () => {
    window.removeEventListener('popstate', handlePopState);
  };
  }, []);
  useEffect(() => {
    const showReconciliationNotice = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) setReconciliationNotice(detail.message);
    };
    window.addEventListener('order-reconciliation-notification', showReconciliationNotice);
    return () => window.removeEventListener('order-reconciliation-notification', showReconciliationNotice);
  }, []);

  const handlePlaceOrder = async (orderData: OrderSubmission) => {
    const clientOrderId = crypto.randomUUID();
    const newTaskId = `ERR-${clientOrderId}`;
    const createdAt = Date.now();
    const newTask: ErrandTask = {
      id: newTaskId,
      storeName: mockStore.name,
      vendorOrigin: mockStore.vendorOrigin,
      dropZone: orderData.dropZone,
      itemCount: orderData.items.reduce((total, item) => total + item.quantity, 0),
      totalAmount: orderData.totalAmount,
      convenienceFee: orderData.convenienceFee,
      status: 'PENDING',
      buyerName: orderData.customerName,
      createdAt,
    };

    await db.createOfflineOrder({
      id: newTaskId,
      buyerStudentId: '2023-99999',
      clientOrderId,
      idempotencyKey: clientOrderId,
      customerName: orderData.customerName,
      customerPhone: orderData.customerPhone,
      deliveryAddress: orderData.deliveryAddress,
      storeId: mockStore.id,
      items: orderData.items,
      totalProductCost: orderData.totalProductCost,
      convenienceFee: orderData.convenienceFee,
      totalAmount: orderData.totalAmount,
      dropZone: orderData.dropZone,
      status: 'PENDING',
      otpCode: '7429',
      isSynced: false,
      createdAt,
      updatedAt: createdAt,
    }, {
      entityType: 'ERRAND_ORDER',
      entityId: newTaskId,
      clientOrderId,
      idempotencyKey: clientOrderId,
      action: 'CREATE',
      payload: {
        clientOrderId,
        buyerStudentId: '2023-99999',
        storeId: orderData.storeId,
        dropZone: orderData.dropZone,
        items: orderData.items,
        totalProductCost: orderData.totalProductCost,
        convenienceFee: orderData.convenienceFee,
        totalAmount: orderData.totalAmount,
      },
    });

    setTasks((prev) => [newTask, ...prev]);
    setActiveTab('dispatch');
  };

  const handleProfileImageSave = async (image: string) => {
    await db.saveProfileImage(image, LOCAL_DEMO_PROFILE_ID);
    setProfileImage(image);
    setProfileImageLoadError(null);
  };

  const handleProfileImageDelete = async () => {
    await db.deleteProfileImage(LOCAL_DEMO_PROFILE_ID);
    setProfileImage(null);
    setProfileImageLoadError(null);
  };

  const handleAcceptTask = (taskId: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: 'ACCEPTED', runnerName: 'Me (Courier)' } : t))
    );
  };

  const handleUpdateStatus = (taskId: string, newStatus: ErrandTask['status']) => {
    if (newStatus === 'COMPLETED') {
      setActiveOtpModalErrandId(taskId);
      return;
    }
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: newStatus } : t)));
  };

  const handleVerifyOtp = (otp: string) => {
    if (otp === '7429') {
      if (activeOtpModalErrandId) {
        setTasks((prev) =>
          prev.map((t) => (t.id === activeOtpModalErrandId ? { ...t, status: 'COMPLETED' } : t))
        );
      }
      return true;
    }
    return false;
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      await syncEngine.triggerSync();
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAcceptModifiedOrder = async (itemId: number) => {
    const item = await db.syncQueue.get(itemId);
    const proposedPayload = item?.proposedPayload;
    if (!item || !proposedPayload) return;
    await db.transaction('rw', db.syncQueue, db.orders, async () => {
      await db.syncQueue.update(itemId, {
        payload: proposedPayload,
        proposedPayload: undefined,
        status: 'PENDING',
        errorMessage: undefined,
        reasonCode: undefined,
        updatedAt: Date.now(),
      });
      await db.orders.update(item.entityId, {
        items: proposedPayload.items,
        totalProductCost: proposedPayload.totalProductCost,
        convenienceFee: proposedPayload.convenienceFee,
        totalAmount: proposedPayload.totalAmount,
        reconciliationMessage: 'Updated server price accepted. Waiting to sync.',
        updatedAt: Date.now(),
      });
    });
    await handleSyncNow();
  };

  const handleSignOut = () => {
    window.localStorage.removeItem('accessToken');
    setAccessToken(null);
  };

  if (currentPath.startsWith('/store/')) {
  if (!previewProfile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-100 p-6">
        <h1 className="text-2xl font-bold text-slate-900">
          Store Preview Not Found
        </h1>
        <p className="text-slate-600 mt-2">
          Please return to the Store Builder and create a preview.
        </p>
        <button
          onClick={() => {
            window.history.pushState({}, '', '/');
            setCurrentPath('/');
            setActiveTab('store-builder');
          }}
          className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-md"
        >
          Back to Store Builder
        </button>
      </div>
    );
  }

  return (
    <StorePreview
      profile={previewProfile}
      onBack={() => {
        window.history.pushState({}, '', '/');
        setCurrentPath('/');
        setActiveTab('store-builder');
      }}
    />
  );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      {reconciliationNotice && (
        <div role="alert" className="flex items-center justify-between bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>{reconciliationNotice}</span>
          <button type="button" onClick={() => setReconciliationNotice(null)} aria-label="Dismiss order update">
            Dismiss
          </button>
        </div>
      )}
      <Navbar
        isOnline={!isSimulatedOffline}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pendingSyncCount={pendingSyncQueue.length}
      />

      <OfflineBanner
        isOnline={!isSimulatedOffline}
        isSyncing={isSyncing}
        pendingCount={pendingSyncQueue.length}
        onSyncNow={handleSyncNow}
        onToggleSimulatedOffline={() => setIsSimulatedOffline(!isSimulatedOffline)}
        isSimulatedOffline={isSimulatedOffline}
      />

      <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {accessToken ? (
          <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">You are signed in</h2>
              <p className="text-sm text-slate-600">Your dashboard remains available while signed in or out.</p>
            </div>
            <Button variant="outline" onClick={handleSignOut}>
              Sign out
            </Button>
          </Card>
        ) : (
          <SignIn onSignedIn={setAccessToken} />
        )}
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Domain Tab Switcher for Sprint 0 Showcase */}
        <div className="flex sm:hidden overflow-x-auto gap-2 pb-3 mb-4">
          <Button
            size="sm"
            variant={activeTab === 'storefront' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('storefront')}
          >
            Storefront
          </Button>

          <Button
            size="sm"
            variant={activeTab === 'store-builder' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('store-builder')}
          >
            Store Builder
          </Button>

          <Button
            size="sm"
            variant={activeTab === 'dispatch' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('dispatch')}
          >
            Dispatch
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'guardrails' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('guardrails')}
          >
            Guardrails
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'offline' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('offline')}
          >
            Sync Outbox
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'profile' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('profile')}
          >
            Profile
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'settings' ? 'primary' : 'ghost'}
            onClick={() => setActiveTab('settings')}
          >
            Profile Settings
          </Button>
        </div>

        {activeTab === 'storefront' && (
          <div className="space-y-6">
            <UserProfile key={accessToken ?? 'signed-out'} compact />
            <StoreCatalog
              store={mockStore}
              products={mockProducts}
              onPlaceOrder={handlePlaceOrder}
            />
          </div>
        )}

        {activeTab === 'store-builder' && <StoreBuilder />}
        
        {activeTab === 'dispatch' && (
          <ErrandFeed
            tasks={tasks}
            isLockedBySchedule={isLocked}
            onAcceptTask={handleAcceptTask}
            onUpdateStatus={handleUpdateStatus}
          />
        )}

        {activeTab === 'guardrails' && (
          <AcademicScheduleGuard
            studentName="Amina Radiamoda"
            studentId="2023-01429"
            schedules={mockSchedules}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileImageSettings
            image={profileImage}
            loadError={profileImageLoadError}
            onSave={handleProfileImageSave}
            onDelete={handleProfileImageDelete}
          />
        )}

        {activeTab === 'settings' && <MerchantProfileSettings />}

        {activeTab === 'offline' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Dexie.js IndexedDB Outbox & Sync Status
                </h2>
                <p className="text-xs text-slate-500">
                  Transactional client-side mutation journal awaiting NestJS API reconciliation
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                isLoading={isSyncing}
                onClick={handleSyncNow}
                disabled={isSimulatedOffline || pendingSyncQueue.length === 0}
              >
                Trigger Sync ({pendingSyncQueue.length})
              </Button>
            </div>

            <Card>
              {syncQueueItems.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-sm">
                  No client mutations have been queued.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {syncQueueItems.map((item) => (
                    <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-slate-800 flex items-center gap-2">
                          <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                            {item.action} {item.entityType}
                          </span>
                          <span className="text-slate-500">#{item.entityId}</span>
                        </div>
                        <div className="text-slate-400 text-[11px] mt-0.5 font-mono">
                          Queued: {new Date(item.createdAt).toLocaleTimeString()} | Retries: {item.retryCount}
                        </div>
                        {item.errorMessage && (
                          <p role="status" className="mt-1 max-w-xl text-amber-700">
                            {item.reasonCode ? `${item.reasonCode}: ` : ''}{item.errorMessage}
                          </p>
                        )}
                        {item.status === 'MODIFIED' && item.proposedPayload && item.id !== undefined && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => void handleAcceptModifiedOrder(item.id!)}
                          >
                            Accept updated total ({Number(item.proposedPayload.totalAmount).toFixed(2)})
                          </Button>
                        )}
                      </div>
                      <Badge
                        variant={
                          item.status === 'PENDING' ||
                          item.status === 'FAILED' ||
                          item.status === 'MODIFIED' ||
                          item.status === 'CONFLICT_REJECTED'
                            ? 'warning'
                            : 'info'
                        }
                        size="sm"
                      >
                        {item.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

            </Card>
          </div>
        )}

        {activeTab === 'profile' && <UserProfile key={accessToken ?? 'signed-out'} />}
      </main>

      {/* OTP Modal */}
      {activeOtpModalErrandId && (
        <OTPVerificationModal
          errandId={activeOtpModalErrandId}
          expectedOTP="7429"
          onVerify={handleVerifyOtp}
          onClose={() => setActiveOtpModalErrandId(null)}
        />
      )}

      {/* Sprint 0 Footer */}
      <footer className="bg-slate-900 text-slate-400 text-xs py-4 border-t border-slate-800 text-center">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>MSU Pakawit © 2026 • Mindanao State University Marawi Campus</span>
          <span className="text-slate-500">Sprint 0: Architecture, Setup & Design Standards (5 Scrum Teams)</span>
        </div>
      </footer>
    </div>
  );
};
export default App;
