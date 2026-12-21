import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './modules/offline/db';
import { syncEngine } from './modules/offline/syncEngine';
import { Navbar } from './modules/shared/Navbar';
import { OfflineBanner } from './modules/shared/OfflineBanner';
import { StoreCatalog } from './modules/storefront/StoreCatalog';
import { ProductManagement } from './modules/storefront/ProductManagement';
import { storefrontApi } from './modules/storefront/storefrontApi';
import { ErrandFeed } from './modules/dispatch/ErrandFeed';
import { DEMO_ERRAND_ID, ErrandDetails } from './modules/dispatch/ErrandDetails';
import { NotificationSettings } from './modules/notifications/NotificationSettings';
import { AcademicScheduleGuard } from './modules/guardrails/AcademicScheduleGuard';
import { OTPVerificationModal } from './modules/guardrails/OTPVerificationModal';
import { Card } from './modules/shared/Card';
import { Badge } from './modules/shared/Badge';
import { Button } from './modules/shared/Button';
import { ProfileImageSettings } from './modules/users/ProfileImageSettings';
import { isCourierLockedBySchedule } from './modules/guardrails/scheduleValidator';
import type { ErrandTask } from './modules/dispatch/types';
import type { ScheduleBlock } from './modules/guardrails/types';
import { apiClient } from './modules/shared/apiClient';
import { UserProfile } from './modules/users/UserProfile';

const currentErrandId = (): string | null => {
  const match = window.location.pathname.match(/^\/errands\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
};

// Mock seed data for Sprint 0 inception showcase
const mockStore: VirtualStore = {
  id: 'store-commercial-center-01',
  name: 'Amina\'s Campus Supplies & Snacks',
  hostName: 'Amina Radiamoda',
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
    description: '',
    imageUrls: [],
    category: 'School Supplies',
    basePrice: 45.0,
    markupPrice: 49.5,
    isAvailable: true,
    isActive: true,
  },
  {
    id: 'prod-pilot-g2',
    storeId: 'store-commercial-center-01',
    name: 'Pilot G2 Gel Pen 0.5 Black',
    description: '',
    imageUrls: [],
    category: 'School Supplies',
    basePrice: 65.0,
    markupPrice: 71.5,
    isAvailable: true,
    isActive: true,
  },
  {
    id: 'prod-pater-chicken',
    storeId: 'store-commercial-center-01',
    name: 'Traditional Chicken Pater (Spicy Palapa)',
    description: '',
    imageUrls: [],
    category: 'Campus Food',
    basePrice: 50.0,
    markupPrice: 55.0,
    isAvailable: true,
    isActive: true,
  },
  {
    id: 'prod-usb-otg',
    storeId: 'store-commercial-center-01',
    name: 'USB Type-C OTG Flash Drive 32GB',
    description: '',
    imageUrls: [],
    category: 'Electronics',
    basePrice: 220.0,
    markupPrice: 242.0,
    isAvailable: true,
    isActive: true,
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
  const [detailErrandId, setDetailErrandId] = useState<string | null>(currentErrandId);
  const [activeTab, setActiveTab] = useState(() => currentErrandId() ? 'dispatch' : 'storefront');
  const [catalogStore, setCatalogStore] = useState<VirtualStore>(mockStore);
  const [catalogProducts, setCatalogProducts] = useState<ProductItem[]>(mockProducts);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    window.localStorage.getItem('accessToken'),
  );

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
    try {
      apiClient.setAccessToken(sessionStorage.getItem('pakawitAccessToken'));
    } catch {
      apiClient.setAccessToken(null);
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const errandId = currentErrandId();
      setDetailErrandId(errandId);
      if (errandId) setActiveTab('dispatch');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleTabChange = (tab: string) => {
    if (detailErrandId) {
      window.history.pushState({}, '', '/');
      setDetailErrandId(null);
    }
    setActiveTab(tab);
  };

  useEffect(() => {
    syncEngine.initAutoSync();
    return () => syncEngine.cleanup();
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
    const newTask: ErrandTask = {
      id: newTaskId,
      storeName: catalogStore.name,
      vendorOrigin: catalogStore.vendorOrigin,
      dropZone: orderData.dropZone,
      itemCount: orderData.items.reduce((total, item) => total + item.quantity, 0),
      totalAmount: orderData.totalAmount,
      convenienceFee: orderData.convenienceFee,
      status: 'PENDING',
      buyerName: orderData.customerName,
      createdAt: Date.now(),
    };

    // Save to Dexie IndexedDB
    await db.orders.put({
      id: newTaskId,
      buyerStudentId: '2023-99999',
      storeId: catalogStore.id,
      clientOrderId,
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
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    // Queue in Dexie outbox
    await db.queueSync({
      entityType: 'ERRAND_ORDER',
      entityId: newTaskId,
      clientOrderId,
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
    handleTabChange('dispatch');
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
    if (!item?.proposedPayload) return;
    await db.transaction('rw', db.syncQueue, db.orders, async () => {
      await db.syncQueue.update(itemId, {
        payload: item.proposedPayload!,
        proposedPayload: undefined,
        status: 'PENDING',
        errorMessage: undefined,
        reasonCode: undefined,
        updatedAt: Date.now(),
      });
      await db.orders.update(item.entityId, {
        items: item.proposedPayload.items,
        totalProductCost: item.proposedPayload.totalProductCost,
        convenienceFee: item.proposedPayload.convenienceFee,
        totalAmount: item.proposedPayload.totalAmount,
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
        onTabChange={handleTabChange}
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
            onClick={() => handleTabChange('storefront')}
          >
            Storefront
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'catalog-management' ? 'primary' : 'ghost'}
            onClick={() => handleTabChange('catalog-management')}
          >
            Manage Catalog
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'dispatch' ? 'primary' : 'ghost'}
            onClick={() => handleTabChange('dispatch')}
          >
            Dispatch
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'guardrails' ? 'primary' : 'ghost'}
            onClick={() => handleTabChange('guardrails')}
          >
            Guardrails
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'offline' ? 'primary' : 'ghost'}
            onClick={() => handleTabChange('offline')}
          >
            Sync Outbox
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'notifications' ? 'primary' : 'ghost'}
            onClick={() => handleTabChange('notifications')}
          >
            Notifications
           </Button>
          <Button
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

        {detailErrandId ? (
          <ErrandDetails
            errandId={detailErrandId}
            isDemo={detailErrandId === DEMO_ERRAND_ID}
            onBack={() => handleTabChange('dispatch')}
          />
        ) : (null)}
        {activeTab === 'storefront' && (
          <div className="space-y-6">
            <UserProfile key={accessToken ?? 'signed-out'} compact />
            <StoreCatalog
             store={catalogStore}
            products={catalogProducts}
            onPlaceOrder={handlePlaceOrder}
            />
          </div>
        )}

        {activeTab === 'catalog-management' && (
          <ProductManagement onCatalogChanged={(storeId) => { void refreshPublicCatalog(storeId); }} />
        )}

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
