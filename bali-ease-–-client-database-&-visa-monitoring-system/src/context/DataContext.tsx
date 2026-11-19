import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  orderBy,
  limit,
  getDocs,
  getDocFromServer,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { SUPER_ADMIN_EMAIL, useAuth } from './AuthContext';
import {
  VisaClient,
  MasterDataItem,
  MasterCategory,
  ReminderSetting,
  FollowUpRecord,
  FollowUpCycle,
  AuditLog,
  StayPermitReminderItem,
  VisaService,
  UserProfile,
  BulkActionResult,
  BulkActionItemError,
} from '../types';
import {
  calculateRemainingDays,
  getTodayWITAString,
  normalizeDateString,
  calculateReminderDate,
  isValidDateString,
  getReminderStageAndPriority,
} from '../utils/dateUtils';

export interface ResetResult {
  module: 'VISA_DATABASE' | 'STAY_PERMIT_REMINDER' | 'FOLLOW_UP_MANAGEMENT';
  processedCount: number;
  details: string;
  timestamp: string;
}

interface DataContextType {
  clients: VisaClient[];
  followUpCycles: FollowUpCycle[];
  masterData: MasterDataItem[];
  reminderSettings: ReminderSetting[];
  visaServices: VisaService[];
  followUps: FollowUpRecord[];
  auditLogs: AuditLog[];
  staffUsers: UserProfile[];
  loading: boolean;
  // CRUD Clients
  addClient: (clientData: Omit<VisaClient, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdById'>) => Promise<string>;
  updateClient: (id: string, clientData: Partial<VisaClient>) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  // Bulk Actions - Visa Database
  bulkUpdateClients: (
    clientIds: string[],
    fieldsToUpdate: Partial<VisaClient>,
    actionLabel?: string
  ) => Promise<BulkActionResult>;
  bulkDeleteClients: (clientIds: string[]) => Promise<BulkActionResult>;
  // Master Data
  getMasterOptions: (category: MasterCategory) => string[];
  addMasterItem: (category: MasterCategory, value: string, label: string) => Promise<void>;
  updateMasterItem: (id: string, value: string, label: string) => Promise<void>;
  deleteMasterItem: (id: string) => Promise<void>;
  // Visa Services (Settings)
  addVisaService: (serviceData: Omit<VisaService, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy'>) => Promise<string>;
  updateVisaService: (id: string, serviceData: Partial<VisaService>) => Promise<void>;
  deleteVisaService: (id: string) => Promise<void>;
  // Reminder Settings
  addReminderSetting: (service: string, daysBeforeExpiry: number) => Promise<void>;
  updateReminderSetting: (id: string, daysBeforeExpiry: number, isActive: boolean) => Promise<void>;
  // Follow Up & Lifecycle
  moveToFollowUp: (clientId: string) => Promise<void>;
  bulkMoveToFollowUp: (clientIds: string[]) => Promise<BulkActionResult>;
  bulkDismissReminders: (clientIds: string[], reason: string) => Promise<BulkActionResult>;
  addFollowUp: (followUp: {
    clientId: string;
    followUpDate: string;
    status: string;
    remark: string;
    nextFollowUpDate?: string;
    communicationMethod?: string;
    clientResponse?: string;
    csName?: string;
    newStayPermitDate?: string;
    closingReason?: string;
  }) => Promise<void>;
  bulkUpdateFollowUp: (params: {
    clientIds: string[];
    status?: string;
    assignedCsId?: string;
    assignedCsName?: string;
    nextFollowUpDate?: string;
    note?: string;
    communicationMethod?: string;
    closingReason?: string;
    newStayPermitDate?: string;
    actionType: 'CHANGE_STATUS' | 'ASSIGN_CS' | 'SET_NEXT_DATE' | 'ADD_NOTES' | 'CLOSE_CYCLES';
  }) => Promise<BulkActionResult>;
  // Batch Import
  batchImportClients: (
    items: Omit<VisaClient, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdById'>[],
    updateDuplicates: boolean
  ) => Promise<{ imported: number; updated: number; skipped: number; failed: number }>;
  // Reminders helper
  getReminderInfo: (client: VisaClient) => StayPermitReminderItem | null;
  activeReminders: StayPermitReminderItem[];
  // Super Admin Reset Functions
  resetVisaDatabase: () => Promise<ResetResult>;
  resetStayPermitReminder: () => Promise<ResetResult>;
  resetFollowUpManagement: () => Promise<ResetResult>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, userProfile, isAdmin, isSuperAdmin, hasPermission, recordAudit } = useAuth();

  const [clients, setClients] = useState<VisaClient[]>([]);
  const [followUpCycles, setFollowUpCycles] = useState<FollowUpCycle[]>([]);
  const [masterData, setMasterData] = useState<MasterDataItem[]>([]);
  const [reminderSettings, setReminderSettings] = useState<ReminderSetting[]>([]);
  const [visaServices, setVisaServices] = useState<VisaService[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Listen to Firestore collections when user is authenticated
  useEffect(() => {
    if (!currentUser) {
      setClients([]);
      setFollowUpCycles([]);
      setMasterData([]);
      setReminderSettings([]);
      setVisaServices([]);
      setFollowUps([]);
      setAuditLogs([]);
      setStaffUsers([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    // 1. Clients
    const unsubClients = onSnapshot(
      collection(db, 'visaClients'),
      (snapshot) => {
        const list: VisaClient[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as VisaClient);
        });
        setClients(list);
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'visaClients');
      }
    );

    // 2. Follow Up Cycles
    const unsubCycles = onSnapshot(
      collection(db, 'followUpCycles'),
      (snapshot) => {
        const list: FollowUpCycle[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as FollowUpCycle);
        });
        setFollowUpCycles(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'followUpCycles');
      }
    );

    // 3. Master Data
    const unsubMaster = onSnapshot(
      collection(db, 'masterData'),
      (snapshot) => {
        const list: MasterDataItem[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as MasterDataItem);
        });
        list.sort((a, b) => (a.order || 0) - (b.order || 0));
        setMasterData(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'masterData');
      }
    );

    // 4. Reminder Settings
    const unsubReminders = onSnapshot(
      collection(db, 'reminderSettings'),
      (snapshot) => {
        const list: ReminderSetting[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as ReminderSetting);
        });
        setReminderSettings(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reminderSettings');
      }
    );

    // 5. Visa Services (Settings -> Visa Services)
    const unsubVisaServices = onSnapshot(
      collection(db, 'visaServices'),
      async (snapshot) => {
        if (snapshot.empty && isAdmin) {
          const batch = writeBatch(db);
          const defaultServices: Omit<VisaService, 'id'>[] = [
            { serviceName: 'E28A - Working ITAS', category: 'ITAS', duration: '1 Year', reminderBeforeExpiry: 80, status: 'Active' },
            { serviceName: 'Altus ITAS', category: 'ITAS', duration: '1 Year', reminderBeforeExpiry: 80, status: 'Active' },
            { serviceName: 'E33G - Remote Worker (Nomad)', category: 'Visa Tinggal Terbatas', duration: '1 Year', reminderBeforeExpiry: 60, status: 'Active' },
            { serviceName: 'D12 - Pre-Investment Visa', category: 'Kunjungan', duration: '1 Year', reminderBeforeExpiry: 60, status: 'Active' },
            { serviceName: 'Investor ITAS (2 Years)', category: 'ITAS', duration: '2 Years', reminderBeforeExpiry: 90, status: 'Active' },
            { serviceName: 'Retirement ITAS', category: 'ITAS', duration: '1 Year', reminderBeforeExpiry: 60, status: 'Active' },
            { serviceName: 'Tourist Visa Extension (60 Days)', category: 'Kunjungan', duration: '60 Days', reminderBeforeExpiry: 30, status: 'Active' },
            { serviceName: 'Visa on Arrival (VoA) Extension', category: 'Kunjungan', duration: '30 Days', reminderBeforeExpiry: 14, status: 'Active' },
          ];
          defaultServices.forEach((s) => {
            const ref = doc(collection(db, 'visaServices'));
            batch.set(ref, {
              ...s,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              updatedBy: 'System Seed',
            });
          });
          await batch.commit();
          return;
        }

        const list: VisaService[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as VisaService);
        });
        setVisaServices(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'visaServices');
      }
    );

    // 6. Follow Up History (append-only communication timeline)
    const unsubFollowUps = onSnapshot(
      query(collection(db, 'followUpHistory'), orderBy('createdAt', 'desc'), limit(1000)),
      (snapshot) => {
        const list: FollowUpRecord[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as FollowUpRecord);
        });
        setFollowUps(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'followUpHistory');
      }
    );

    // 7. Staff Users (for CS assignment dropdown)
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const list: UserProfile[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ uid: docSnap.id, ...docSnap.data() } as UserProfile);
        });
        setStaffUsers(list);
      },
      (err) => {
        console.warn('Could not list staff users:', err);
      }
    );

    // 8. Audit Logs (Admin & Super Admin only)
    let unsubAudit = () => {};
    if (isAdmin) {
      unsubAudit = onSnapshot(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(300)),
        (snapshot) => {
          const list: AuditLog[] = [];
          snapshot.forEach((docSnap) => {
            list.push({ id: docSnap.id, ...docSnap.data() } as AuditLog);
          });
          setAuditLogs(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'auditLogs');
        }
      );
    } else {
      setAuditLogs([]);
    }

    return () => {
      unsubClients();
      unsubCycles();
      unsubMaster();
      unsubReminders();
      unsubVisaServices();
      unsubFollowUps();
      unsubUsers();
      unsubAudit();
    };
  }, [currentUser, isAdmin]);

  // Master options helper
  const getMasterOptions = (category: MasterCategory): string[] => {
    return masterData
      .filter((item) => item.category === category)
      .map((item) => item.value);
  };

  // Add Client
  const addClient = async (
    clientData: Omit<VisaClient, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdById'>
  ): Promise<string> => {
    if (!isAdmin && !hasPermission('canCreateClient')) {
      throw new Error('Anda tidak memiliki izin untuk menambah data client.');
    }
    try {
      const now = new Date().toISOString();
      const payload = {
        ...clientData,
        date: normalizeDateString(clientData.date || getTodayWITAString()),
        staypermit: normalizeDateString(clientData.staypermit),
        noPassport: String(clientData.noPassport || '').trim(),
        clientPhone: String(clientData.clientPhone || '').trim(),
        cycleStatus: clientData.cycleStatus || 'NOT_FOLLOWED_UP',
        createdAt: now,
        createdBy: userProfile?.displayName || currentUser?.email || 'User',
        createdById: currentUser?.uid || '',
        updatedAt: now,
        updatedBy: userProfile?.displayName || currentUser?.email || 'User',
        updatedById: currentUser?.uid || '',
      };

      const docRef = await addDoc(collection(db, 'visaClients'), payload);
      await recordAudit(
        'CREATE_CLIENT',
        `${payload.namaClient} (${payload.noPassport})`,
        `Created client for service ${payload.service}`
      );
      return docRef.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'visaClients');
    }
  };

  // Update Client
  const updateClient = async (id: string, clientData: Partial<VisaClient>): Promise<void> => {
    if (!isAdmin && !hasPermission('canEditClient')) {
      throw new Error('Anda tidak memiliki izin untuk mengedit data client.');
    }
    try {
      const existingClient = clients.find((c) => c.id === id);
      const clientRef = doc(db, 'visaClients', id);
      const now = new Date().toISOString();
      const payload: Record<string, any> = {
        ...clientData,
        updatedAt: now,
        updatedBy: userProfile?.displayName || currentUser?.email || 'User',
        updatedById: currentUser?.uid || '',
      };
      if (payload.date) payload.date = normalizeDateString(payload.date);
      if (payload.staypermit !== undefined) {
        const nextExp = normalizeDateString(payload.staypermit);
        payload.staypermit = nextExp;
        // If stay permit date changed on a closed/completed/dismissed client, allow a fresh reminder cycle
        if (
          existingClient &&
          nextExp &&
          nextExp !== normalizeDateString(existingClient.staypermit)
        ) {
          if (existingClient.cycleStatus === 'CLOSED' || existingClient.cycleStatus === 'COMPLETED') {
            payload.cycleStatus = 'NOT_FOLLOWED_UP';
            payload.closedForExpiry = '';
            payload.closingReason = '';
          }
          if (existingClient.dismissedForExpiry) {
            payload.dismissedForExpiry = '';
            payload.dismissedReason = '';
          }
        }
      }
      if (payload.noPassport) payload.noPassport = String(payload.noPassport).trim();
      if (payload.clientPhone !== undefined) payload.clientPhone = String(payload.clientPhone || '').trim();

      await updateDoc(clientRef, payload);
      await recordAudit(
        'UPDATE_CLIENT',
        payload.namaClient || existingClient?.namaClient || id,
        `Updated client details (${payload.service || existingClient?.service || 'visa record'})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `visaClients/${id}`);
    }
  };

  // Delete Client (Admin only or canDeleteClient)
  const deleteClient = async (id: string): Promise<void> => {
    if (!isAdmin && !hasPermission('canDeleteClient')) {
      throw new Error('Hanya Admin yang memiliki izin untuk menghapus data client.');
    }
    try {
      const target = clients.find((c) => c.id === id);
      await deleteDoc(doc(db, 'visaClients', id));
      await recordAudit(
        'DELETE_CLIENT',
        target ? `${target.namaClient} (${target.noPassport})` : id,
        'Deleted client record from Visa Database'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `visaClients/${id}`);
    }
  };

  // Visa Services CRUD
  const addVisaService = async (
    serviceData: Omit<VisaService, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy'>
  ): Promise<string> => {
    if (!isAdmin && !hasPermission('canEditReminderSettings')) {
      throw new Error('Hanya Admin yang dapat mengelola Visa Services.');
    }
    try {
      const now = new Date().toISOString();
      const payload = {
        ...serviceData,
        serviceName: serviceData.serviceName.trim(),
        category: serviceData.category.trim(),
        duration: serviceData.duration.trim(),
        reminderBeforeExpiry: Number(serviceData.reminderBeforeExpiry) || 60,
        status: serviceData.status || 'Active',
        createdAt: now,
        updatedAt: now,
        updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
      };

      const docRef = await addDoc(collection(db, 'visaServices'), payload);

      const existingRem = reminderSettings.find(
        (r) => r.service.trim().toLowerCase() === payload.serviceName.toLowerCase()
      );
      if (existingRem) {
        await updateDoc(doc(db, 'reminderSettings', existingRem.id), {
          daysBeforeExpiry: payload.reminderBeforeExpiry,
          isActive: payload.status === 'Active',
          updatedAt: now,
          updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
        });
      } else {
        await addDoc(collection(db, 'reminderSettings'), {
          service: payload.serviceName,
          daysBeforeExpiry: payload.reminderBeforeExpiry,
          isActive: payload.status === 'Active',
          updatedAt: now,
          updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
        });
      }

      const existingMaster = masterData.find(
        (m) => m.category === 'service' && m.value.trim().toLowerCase() === payload.serviceName.toLowerCase()
      );
      if (!existingMaster) {
        await addDoc(collection(db, 'masterData'), {
          category: 'service',
          value: payload.serviceName,
          label: payload.serviceName,
          order: masterData.filter((m) => m.category === 'service').length + 1,
          createdAt: now,
        });
      }

      await recordAudit('VISA_SERVICE_CHANGE', payload.serviceName, `Created visa service with reminder ${payload.reminderBeforeExpiry} days`);
      return docRef.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'visaServices');
    }
  };

  const updateVisaService = async (id: string, serviceData: Partial<VisaService>): Promise<void> => {
    if (!isAdmin && !hasPermission('canEditReminderSettings')) {
      throw new Error('Hanya Admin yang dapat mengelola Visa Services.');
    }
    try {
      const now = new Date().toISOString();
      const payload: Record<string, any> = {
        ...serviceData,
        updatedAt: now,
        updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
      };
      if (payload.serviceName) payload.serviceName = payload.serviceName.trim();
      if (payload.reminderBeforeExpiry) payload.reminderBeforeExpiry = Number(payload.reminderBeforeExpiry);

      await updateDoc(doc(db, 'visaServices', id), payload);

      const target = visaServices.find((s) => s.id === id);
      const name = payload.serviceName || target?.serviceName || '';

      if (name) {
        const existingRem = reminderSettings.find(
          (r) => r.service.trim().toLowerCase() === name.toLowerCase()
        );
        const days = payload.reminderBeforeExpiry ?? target?.reminderBeforeExpiry ?? 60;
        const isActive = (payload.status ?? target?.status) === 'Active';

        if (existingRem) {
          await updateDoc(doc(db, 'reminderSettings', existingRem.id), {
            daysBeforeExpiry: days,
            isActive,
            updatedAt: now,
            updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
          });
        }
      }

      await recordAudit('VISA_SERVICE_CHANGE', name || id, 'Updated visa service details');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `visaServices/${id}`);
    }
  };

  const deleteVisaService = async (id: string): Promise<void> => {
    if (!isAdmin) {
      throw new Error('Hanya Admin yang dapat menghapus Visa Service.');
    }
    try {
      const target = visaServices.find((s) => s.id === id);
      await deleteDoc(doc(db, 'visaServices', id));
      await recordAudit('VISA_SERVICE_CHANGE', target?.serviceName || id, 'Deleted visa service');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `visaServices/${id}`);
    }
  };

  // Master Data CRUD
  const addMasterItem = async (category: MasterCategory, value: string, label: string): Promise<void> => {
    if (!isAdmin) throw new Error('Hanya Admin yang dapat menambah Master Data.');
    try {
      const itemData = {
        category,
        value: value.trim(),
        label: label.trim(),
        order: masterData.filter((m) => m.category === category).length + 1,
        createdAt: new Date().toISOString(),
      };
      await addDoc(collection(db, 'masterData'), itemData);
      await recordAudit('MASTER_DATA_CHANGE', `${category}: ${value}`, 'Added new master data item');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'masterData');
    }
  };

  const updateMasterItem = async (id: string, value: string, label: string): Promise<void> => {
    if (!isAdmin) throw new Error('Hanya Admin yang dapat mengubah Master Data.');
    try {
      await updateDoc(doc(db, 'masterData', id), {
        value: value.trim(),
        label: label.trim(),
      });
      await recordAudit('MASTER_DATA_CHANGE', id, `Updated master data item value to "${value}"`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `masterData/${id}`);
    }
  };

  const deleteMasterItem = async (id: string): Promise<void> => {
    if (!isAdmin) throw new Error('Hanya Admin yang dapat menghapus Master Data.');
    try {
      const item = masterData.find((m) => m.id === id);
      await deleteDoc(doc(db, 'masterData', id));
      await recordAudit('MASTER_DATA_CHANGE', item ? `${item.category}: ${item.value}` : id, 'Deleted master data item');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `masterData/${id}`);
    }
  };

  // Reminder Settings CRUD
  const addReminderSetting = async (service: string, daysBeforeExpiry: number): Promise<void> => {
    if (!isAdmin) throw new Error('Hanya Admin yang dapat menambah Reminder Setting.');
    try {
      await addDoc(collection(db, 'reminderSettings'), {
        service: service.trim(),
        daysBeforeExpiry,
        isActive: true,
        updatedAt: new Date().toISOString(),
        updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
      });
      await recordAudit('REMINDER_SETTINGS_CHANGE', service, `Configured reminder: ${daysBeforeExpiry} days`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reminderSettings');
    }
  };

  const updateReminderSetting = async (id: string, daysBeforeExpiry: number, isActive: boolean): Promise<void> => {
    if (!isAdmin) throw new Error('Hanya Admin yang dapat mengubah Reminder Setting.');
    try {
      const item = reminderSettings.find((r) => r.id === id);
      await updateDoc(doc(db, 'reminderSettings', id), {
        daysBeforeExpiry,
        isActive,
        updatedAt: new Date().toISOString(),
        updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
      });
      await recordAudit(
        'REMINDER_SETTINGS_CHANGE',
        item?.service || id,
        `Updated reminder to ${daysBeforeExpiry} days (Active: ${isActive})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reminderSettings/${id}`);
    }
  };

  // Move client from Stay Permit Reminder -> Follow Up Management
  const moveToFollowUp = async (clientId: string): Promise<void> => {
    if (!isAdmin && !hasPermission('canAddFollowUp')) {
      throw new Error('Anda tidak memiliki izin untuk memindahkan client ke Follow Up Management.');
    }

    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      throw new Error('Data client tidak ditemukan di Visa Database.');
    }

    // Prevent duplicate active cycles
    const existingActiveCycle = followUpCycles.find(
      (cy) => cy.clientId === clientId && cy.cycleStatus === 'IN_FOLLOW_UP'
    );
    if (client.cycleStatus === 'IN_FOLLOW_UP' || existingActiveCycle) {
      throw new Error(`Client "${client.namaClient}" sudah berada dalam antrean Follow Up Management.`);
    }

    try {
      const now = new Date().toISOString();
      const todayWITA = getTodayWITAString();
      const csId = userProfile?.userId || currentUser?.uid || '';
      const csName = userProfile?.displayName || currentUser?.email || 'CS Agent';
      const normalizedExpiry = normalizeDateString(client.staypermit);

      const batch = writeBatch(db);
      const cycleRef = doc(collection(db, 'followUpCycles'));
      const historyRef = doc(collection(db, 'followUpHistory'));
      const clientRef = doc(db, 'visaClients', clientId);

      const newCycle: FollowUpCycle = {
        id: cycleRef.id,
        clientId,
        cycleStatus: 'IN_FOLLOW_UP',
        followUpStatus: 'Pending Contact',
        firstFollowUpDate: todayWITA,
        movedToFollowUpAt: now,
        movedById: csId,
        movedByName: csName,
        assignedCsId: csId,
        assignedCsName: csName,
        lastContactedAt: '',
        nextFollowUpDate: '',
        clientResponse: '',
        remark: client.remark || '',
        stayPermitAtCycleStart: normalizedExpiry,
        createdAt: now,
        updatedAt: now,
      };

      batch.set(cycleRef, newCycle);

      batch.update(clientRef, {
        cycleStatus: 'IN_FOLLOW_UP',
        activeCycleId: cycleRef.id,
        movedToFollowUpAt: now,
        firstFollowUpDate: todayWITA,
        assignedCsId: csId,
        assignedCsName: csName,
        statusFollowUp: 'Pending Contact',
        updatedAt: now,
        updatedBy: csName,
        updatedById: currentUser?.uid || '',
      });

      const initHistory: Omit<FollowUpRecord, 'id'> = {
        clientId,
        cycleId: cycleRef.id,
        clientName: client.namaClient || '',
        noPassport: client.noPassport || '',
        service: client.service || '',
        followUpDate: todayWITA,
        userId: csId,
        userName: csName,
        communicationMethod: 'Sistem',
        result: 'Dipindahkan dari Stay Permit Reminder',
        clientResponse: '',
        status: 'Pending Contact',
        remark: 'Client dipindahkan dari Stay Permit Reminder ke Follow Up Management (Status awal: Pending Contact).',
        nextFollowUpDate: '',
        createdAt: now,
      };
      batch.set(historyRef, initHistory);

      await batch.commit();

      await recordAudit(
        'MOVE_TO_FOLLOW_UP',
        `${client.namaClient} (${client.noPassport})`,
        `Moved to Follow Up Management by ${csName} (Status: Pending Contact, Expiry: ${normalizedExpiry})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `followUpCycles/${clientId}`);
    }
  };

  // Add Follow-up (Append-only communication history + cycle/renewal/close lifecycle)
  const addFollowUp = async (followUp: {
    clientId: string;
    followUpDate: string;
    status: string;
    remark: string;
    nextFollowUpDate?: string;
    communicationMethod?: string;
    clientResponse?: string;
    csName?: string;
    newStayPermitDate?: string;
    closingReason?: string;
  }): Promise<void> => {
    if (!isAdmin && !hasPermission('canAddFollowUp')) {
      throw new Error('Anda tidak memiliki izin untuk menambah follow-up.');
    }

    const client = clients.find((c) => c.id === followUp.clientId);
    if (!client) {
      throw new Error('Client tidak ditemukan di Visa Database.');
    }

    try {
      const now = new Date().toISOString();
      const followUpDateNorm = normalizeDateString(followUp.followUpDate || getTodayWITAString());
      const nextFollowUpNorm = followUp.nextFollowUpDate ? normalizeDateString(followUp.nextFollowUpDate) : '';
      const csId = userProfile?.userId || currentUser?.uid || '';
      const csName = (followUp.csName || userProfile?.displayName || currentUser?.email || 'CS Agent').trim();

      const activeCycle = followUpCycles.find(
        (cy) =>
          (client.activeCycleId && cy.id === client.activeCycleId) ||
          (cy.clientId === client.id && cy.cycleStatus === 'IN_FOLLOW_UP')
      );

      const batch = writeBatch(db);
      const cycleRef = activeCycle ? doc(db, 'followUpCycles', activeCycle.id) : doc(collection(db, 'followUpCycles'));
      const cycleId = cycleRef.id;
      const historyRef = doc(collection(db, 'followUpHistory'));
      const clientRef = doc(db, 'visaClients', client.id);

      const isCompletedRenewal = followUp.status === 'Completed';
      const isClosedStatus = followUp.status === 'Not Interested' || followUp.status === 'Closed';
      const oldExpiry = normalizeDateString(client.staypermit);
      const newExpiry = followUp.newStayPermitDate ? normalizeDateString(followUp.newStayPermitDate) : oldExpiry;

      // 1. Always append new follow-up communication log (never overwrite old entries)
      const historyRecord: Omit<FollowUpRecord, 'id'> = {
        clientId: client.id,
        cycleId,
        clientName: client.namaClient || '',
        noPassport: client.noPassport || '',
        service: client.service || '',
        followUpDate: followUpDateNorm,
        userId: csId,
        userName: csName,
        communicationMethod: followUp.communicationMethod || 'WhatsApp',
        result: followUp.status,
        clientResponse: (followUp.clientResponse || '').trim(),
        status: followUp.status,
        remark: followUp.remark.trim(),
        nextFollowUpDate: isCompletedRenewal || isClosedStatus ? '' : nextFollowUpNorm,
        createdAt: now,
      };
      batch.set(historyRef, historyRecord);

      if (isCompletedRenewal) {
        // Renewal Completed lifecycle
        const cyclePayload: Partial<FollowUpCycle> = {
          id: cycleId,
          clientId: client.id,
          cycleStatus: 'COMPLETED',
          followUpStatus: 'Completed',
          firstFollowUpDate: activeCycle?.firstFollowUpDate || client.firstFollowUpDate || followUpDateNorm,
          movedToFollowUpAt: activeCycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
          assignedCsId: csId,
          assignedCsName: csName,
          lastContactedAt: followUpDateNorm,
          nextFollowUpDate: '',
          clientResponse: (followUp.clientResponse || '').trim(),
          remark: followUp.remark.trim(),
          stayPermitAtCycleStart: activeCycle?.stayPermitAtCycleStart || oldExpiry,
          completedAt: now,
          newStayPermitExpiry: newExpiry,
          createdAt: activeCycle?.createdAt || now,
          updatedAt: now,
        };
        batch.set(cycleRef, cyclePayload, { merge: true });

        batch.update(clientRef, {
          staypermit: newExpiry,
          statusFollowUp: 'Completed',
          cycleStatus: 'NOT_FOLLOWED_UP',
          activeCycleId: '',
          lastFollowUpDate: followUpDateNorm,
          lastContactedAt: followUpDateNorm,
          nextFollowUpDate: '',
          clientResponse: (followUp.clientResponse || '').trim(),
          remark: followUp.remark.trim(),
          assignedCsId: csId,
          assignedCsName: csName,
          renewalCompletedForExpiry: oldExpiry,
          closedForExpiry: '',
          closingReason: '',
          updatedAt: now,
          updatedBy: csName,
          updatedById: currentUser?.uid || '',
        });

        await batch.commit();
        await recordAudit(
          'COMPLETE_RENEWAL',
          `${client.namaClient} (${client.noPassport})`,
          `Renewal completed by ${csName}. Stay Permit updated from ${oldExpiry || '-'} to ${newExpiry || '-'}`
        );
      } else if (isClosedStatus) {
        // Not Interested / Closed lifecycle
        const reason = (followUp.closingReason || followUp.remark || '').trim();
        const cyclePayload: Partial<FollowUpCycle> = {
          id: cycleId,
          clientId: client.id,
          cycleStatus: 'CLOSED',
          followUpStatus: followUp.status,
          firstFollowUpDate: activeCycle?.firstFollowUpDate || client.firstFollowUpDate || followUpDateNorm,
          movedToFollowUpAt: activeCycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
          assignedCsId: csId,
          assignedCsName: csName,
          lastContactedAt: followUpDateNorm,
          nextFollowUpDate: '',
          clientResponse: (followUp.clientResponse || '').trim(),
          remark: followUp.remark.trim(),
          closingReason: reason,
          stayPermitAtCycleStart: activeCycle?.stayPermitAtCycleStart || oldExpiry,
          closedAt: now,
          createdAt: activeCycle?.createdAt || now,
          updatedAt: now,
        };
        batch.set(cycleRef, cyclePayload, { merge: true });

        batch.update(clientRef, {
          statusFollowUp: followUp.status,
          cycleStatus: 'CLOSED',
          activeCycleId: '',
          lastFollowUpDate: followUpDateNorm,
          lastContactedAt: followUpDateNorm,
          nextFollowUpDate: '',
          clientResponse: (followUp.clientResponse || '').trim(),
          remark: followUp.remark.trim(),
          closingReason: reason,
          closedForExpiry: oldExpiry,
          assignedCsId: csId,
          assignedCsName: csName,
          updatedAt: now,
          updatedBy: csName,
          updatedById: currentUser?.uid || '',
        });

        await batch.commit();
        await recordAudit(
          'CLOSE_FOLLOW_UP',
          `${client.namaClient} (${client.noPassport})`,
          `Follow-up marked as "${followUp.status}" by ${csName}. Reason: ${reason}`
        );
      } else {
        // Ongoing Follow-up lifecycle (stays in Follow Up Management, never auto-returns to Reminder)
        const cyclePayload: Partial<FollowUpCycle> = {
          id: cycleId,
          clientId: client.id,
          cycleStatus: 'IN_FOLLOW_UP',
          followUpStatus: followUp.status,
          firstFollowUpDate: activeCycle?.firstFollowUpDate || client.firstFollowUpDate || followUpDateNorm,
          movedToFollowUpAt: activeCycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
          assignedCsId: csId,
          assignedCsName: csName,
          lastContactedAt: followUpDateNorm,
          nextFollowUpDate: nextFollowUpNorm,
          clientResponse: (followUp.clientResponse || '').trim(),
          remark: followUp.remark.trim(),
          stayPermitAtCycleStart: activeCycle?.stayPermitAtCycleStart || oldExpiry,
          createdAt: activeCycle?.createdAt || now,
          updatedAt: now,
        };
        batch.set(cycleRef, cyclePayload, { merge: true });

        batch.update(clientRef, {
          cycleStatus: 'IN_FOLLOW_UP',
          activeCycleId: cycleId,
          firstFollowUpDate: activeCycle?.firstFollowUpDate || client.firstFollowUpDate || followUpDateNorm,
          movedToFollowUpAt: activeCycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
          statusFollowUp: followUp.status,
          remark: followUp.remark.trim(),
          clientResponse: (followUp.clientResponse || '').trim(),
          lastFollowUpDate: followUpDateNorm,
          lastContactedAt: followUpDateNorm,
          nextFollowUpDate: nextFollowUpNorm,
          assignedCsId: csId,
          assignedCsName: csName,
          updatedAt: now,
          updatedBy: csName,
          updatedById: currentUser?.uid || '',
        });

        await batch.commit();
        await recordAudit(
          'ADD_FOLLOW_UP',
          `${client.namaClient} (${client.noPassport})`,
          `Status: ${followUp.status} via ${followUp.communicationMethod || 'WhatsApp'}. Remark: ${followUp.remark}`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'followUpHistory');
    }
  };

  // Batch import
  const batchImportClients = async (
    items: Omit<VisaClient, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'createdById'>[],
    updateDuplicates: boolean
  ): Promise<{ imported: number; updated: number; skipped: number; failed: number }> => {
    if (!isAdmin && !hasPermission('canImportExcel')) {
      throw new Error('Anda tidak memiliki izin untuk import Excel.');
    }
    let imported = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    const existingPassportMap = new Map<string, VisaClient>();
    clients.forEach((c) => {
      if (c.noPassport) {
        existingPassportMap.set(c.noPassport.trim().toUpperCase(), c);
      }
    });

    const now = new Date().toISOString();
    const batchSize = 200;
    let currentBatch = writeBatch(db);
    let operationCount = 0;

    for (const item of items) {
      try {
        const passportKey = String(item.noPassport || '').trim().toUpperCase();
        const existing = existingPassportMap.get(passportKey);

        if (existing && !updateDuplicates) {
          skipped++;
          continue;
        }

        const normalizedItem = {
          ...item,
          clientPhone: String(item.clientPhone || '').trim(),
          date: normalizeDateString(item.date || getTodayWITAString()),
          staypermit: normalizeDateString(item.staypermit),
          noPassport: String(item.noPassport || '').trim(),
          updatedAt: now,
          updatedBy: userProfile?.displayName || currentUser?.email || 'Admin',
          updatedById: currentUser?.uid || '',
        };

        if (existing && updateDuplicates) {
          const docRef = doc(db, 'visaClients', existing.id);
          currentBatch.update(docRef, normalizedItem);
          updated++;
        } else {
          const docRef = doc(collection(db, 'visaClients'));
          currentBatch.set(docRef, {
            ...normalizedItem,
            cycleStatus: 'NOT_FOLLOWED_UP',
            createdAt: now,
            createdBy: userProfile?.displayName || currentUser?.email || 'Admin',
            createdById: currentUser?.uid || '',
          });
          imported++;
        }

        operationCount++;

        if (operationCount >= batchSize) {
          await currentBatch.commit();
          currentBatch = writeBatch(db);
          operationCount = 0;
        }
      } catch (err) {
        console.error('Row import error:', err);
        failed++;
      }
    }

    if (operationCount > 0) {
      await currentBatch.commit();
    }

    await recordAudit(
      'IMPORT_EXCEL',
      `Imported: ${imported}, Updated: ${updated}`,
      `Skipped: ${skipped}, Failed: ${failed}`
    );

    return { imported, updated, skipped, failed };
  };

  // Pre-compute active cycle lookups for fast reminder filtering
  const activeCycleClientIds = useMemo(() => {
    const set = new Set<string>();
    followUpCycles.forEach((cy) => {
      if (cy.cycleStatus === 'IN_FOLLOW_UP') {
        set.add(cy.clientId);
      }
    });
    return set;
  }, [followUpCycles]);

  const closedExpiryByClientId = useMemo(() => {
    const map = new Map<string, string>();
    followUpCycles.forEach((cy) => {
      if (cy.cycleStatus === 'CLOSED' && cy.stayPermitAtCycleStart) {
        map.set(cy.clientId, cy.stayPermitAtCycleStart);
      }
    });
    return map;
  }, [followUpCycles]);

  // Compute Reminder information per client (WITA Asia/Makassar):
  // - Must have valid staypermit date & service
  // - Must NOT already have an active follow-up cycle (IN_FOLLOW_UP)
  // - Must NOT be closed (CLOSED / Not Interested) for the same staypermit expiry
  // - Must NOT be completed for the same staypermit expiry (new expiry starts new cycle when entering threshold)
  // - Includes stages H-80, H-60, H-30, H-14, H-7, and Expired (remainingDays <= 0)
  const getReminderInfo = useCallback(
    (client: VisaClient): StayPermitReminderItem | null => {
      if (!client.staypermit || !client.service) return null;
      if (!isValidDateString(client.staypermit)) return null;

      const normalizedExpiry = normalizeDateString(client.staypermit);

      // 1. Exclude if currently in Follow Up Management
      if (client.cycleStatus === 'IN_FOLLOW_UP' || activeCycleClientIds.has(client.id)) {
        return null;
      }

      // 2. Exclude if closed for this expiry date
      if (
        client.cycleStatus === 'CLOSED' &&
        (!client.closedForExpiry || client.closedForExpiry === normalizedExpiry)
      ) {
        return null;
      }
      const closedCycleExpiry = closedExpiryByClientId.get(client.id);
      if (closedCycleExpiry && closedCycleExpiry === normalizedExpiry) {
        return null;
      }

      // 3. Exclude if renewal completed specifically for this unchanged old expiry date
      if (
        client.cycleStatus === 'COMPLETED' &&
        (!client.renewalCompletedForExpiry || client.renewalCompletedForExpiry === normalizedExpiry)
      ) {
        return null;
      }

      // 4. Exclude if explicitly dismissed for this exact expiry date
      if (client.dismissedForExpiry && client.dismissedForExpiry === normalizedExpiry) {
        return null;
      }

      const remainingDays = calculateRemainingDays(normalizedExpiry);
      if (remainingDays === null) return null;

      // 4. Match reminder threshold: check Visa Services first, then Reminder Settings
      let thresholdDays = 80;
      const clientServiceNorm = client.service.trim().toLowerCase();

      const matchedVisaService = visaServices.find(
        (s) => s.serviceName.trim().toLowerCase() === clientServiceNorm
      );

      if (matchedVisaService) {
        if (matchedVisaService.status === 'Inactive') {
          return null;
        }
        thresholdDays = matchedVisaService.reminderBeforeExpiry || 80;
      } else {
        const setting = reminderSettings.find(
          (r) => r.service.trim().toLowerCase() === clientServiceNorm
        );
        if (setting && !setting.isActive) {
          return null;
        }
        thresholdDays = setting ? setting.daysBeforeExpiry : 80;
      }

      // Must be within threshold window or already expired (remainingDays <= thresholdDays)
      if (remainingDays > thresholdDays) {
        return null;
      }

      const { stage, priority, urgency } = getReminderStageAndPriority(remainingDays);
      const reminderDate = calculateReminderDate(normalizedExpiry, thresholdDays) || undefined;

      return {
        client,
        remainingDays,
        urgency,
        stage,
        priority,
        thresholdDays,
        reminderDate,
      };
    },
    [activeCycleClientIds, closedExpiryByClientId, visaServices, reminderSettings]
  );

  // Active stay permit reminders sorted by closest / most urgent expiry (deduplicated 1 per client)
  const activeReminders = useMemo(() => {
    const seen = new Set<string>();
    const list: StayPermitReminderItem[] = [];
    clients.forEach((c) => {
      if (seen.has(c.id)) return;
      const info = getReminderInfo(c);
      if (info) {
        seen.add(c.id);
        list.push(info);
      }
    });

    return list.sort((a, b) => a.remainingDays - b.remainingDays);
  }, [clients, getReminderInfo]);

  // ==================== SUPER ADMIN RESET DATA MODULE ====================
  const verifySuperAdminServerSide = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.email?.trim().toLowerCase() !== SUPER_ADMIN_EMAIL || !isSuperAdmin) {
      throw new Error('Akses Ditolak: Hanya SUPER ADMIN (raychiko83@gmail.com) yang diizinkan melakukan Reset Data.');
    }
    const adminSnap = await getDocFromServer(doc(db, 'admins', fbUser.uid));
    if (!adminSnap.exists() || adminSnap.data()?.role !== 'SUPER_ADMIN') {
      throw new Error('Verifikasi Backend Gagal: Akun tidak terdaftar sebagai SUPER ADMIN di Firestore.');
    }
    return {
      uid: fbUser.uid,
      email: fbUser.email || SUPER_ADMIN_EMAIL,
      name: userProfile?.displayName || 'Super Admin (raychiko83)',
    };
  };

  const batchDeleteCollection = async (collectionName: string): Promise<number> => {
    let deletedCount = 0;
    while (true) {
      const snap = await getDocs(query(collection(db, collectionName), limit(200)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.forEach((d) => {
        batch.delete(d.ref);
        deletedCount++;
      });
      await batch.commit();
    }
    return deletedCount;
  };

  // A. Reset Visa Database
  const resetVisaDatabase = async (): Promise<ResetResult> => {
    const adminActor = await verifySuperAdminServerSide();
    const now = new Date().toISOString();
    try {
      const deletedClients = await batchDeleteCollection('visaClients');
      // Clean orphaned references in followUpCycles & followUpHistory
      const deletedCycles = await batchDeleteCollection('followUpCycles');
      const deletedHistory = await batchDeleteCollection('followUpHistory');
      const totalProcessed = deletedClients + deletedCycles + deletedHistory;

      const details = `Reset Visa Database: Success (${deletedClients} visaClients deleted, ${deletedCycles} orphaned followUpCycles & ${deletedHistory} followUpHistory cleaned). Users, settings, and audit logs preserved.`;
      await recordAudit('RESET_DATA', 'MODUL: VISA DATABASE', details);

      return {
        module: 'VISA_DATABASE',
        processedCount: totalProcessed,
        details,
        timestamp: now,
      };
    } catch (err: any) {
      await recordAudit(
        'RESET_DATA',
        'MODUL: VISA DATABASE',
        `Reset Visa Database: Failed by ${adminActor.name} (${err.message || 'Unknown error'})`
      );
      throw err;
    }
  };

  // B. Reset Stay Permit Reminder
  const resetStayPermitReminder = async (): Promise<ResetResult> => {
    const adminActor = await verifySuperAdminServerSide();
    const now = new Date().toISOString();
    try {
      const snap = await getDocs(collection(db, 'visaClients'));
      let updatedCount = 0;
      let batch = writeBatch(db);
      let opCount = 0;

      for (const docSnap of snap.docs) {
        batch.update(docSnap.ref, {
          reminderStage: '',
          reminderCycleResetAt: now,
          dismissedForExpiry: '',
          dismissedReason: '',
        });
        opCount++;
        updatedCount++;
        if (opCount >= 200) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      }
      if (opCount > 0) {
        await batch.commit();
      }

      const details = `Reset Stay Permit Reminder: Success (${updatedCount} client reminder markers reset & recalculated from Visa Database + Reminder Rules). Visa Database & Follow Up History preserved.`;
      await recordAudit('RESET_DATA', 'MODUL: STAY PERMIT REMINDER', details);

      return {
        module: 'STAY_PERMIT_REMINDER',
        processedCount: updatedCount,
        details,
        timestamp: now,
      };
    } catch (err: any) {
      await recordAudit(
        'RESET_DATA',
        'MODUL: STAY PERMIT REMINDER',
        `Reset Stay Permit Reminder: Failed by ${adminActor.name} (${err.message || 'Unknown error'})`
      );
      throw err;
    }
  };

  // C. Reset Follow Up Management
  const resetFollowUpManagement = async (): Promise<ResetResult> => {
    const adminActor = await verifySuperAdminServerSide();
    const now = new Date().toISOString();
    try {
      const deletedCycles = await batchDeleteCollection('followUpCycles');
      const deletedHistory = await batchDeleteCollection('followUpHistory');

      // Reset follow-up pointers on visaClients while preserving master client records
      const snap = await getDocs(collection(db, 'visaClients'));
      let updatedClients = 0;
      let batch = writeBatch(db);
      let opCount = 0;

      for (const docSnap of snap.docs) {
        batch.update(docSnap.ref, {
          cycleStatus: 'NOT_FOLLOWED_UP',
          activeCycleId: '',
          movedToFollowUpAt: '',
          firstFollowUpDate: '',
          assignedCsId: '',
          assignedCsName: '',
          lastFollowUpDate: '',
          lastContactedAt: '',
          nextFollowUpDate: '',
          clientResponse: '',
          closingReason: '',
          closedForExpiry: '',
          renewalCompletedForExpiry: '',
          statusFollowUp: '',
        });
        opCount++;
        updatedClients++;
        if (opCount >= 200) {
          await batch.commit();
          batch = writeBatch(db);
          opCount = 0;
        }
      }
      if (opCount > 0) {
        await batch.commit();
      }

      const totalProcessed = deletedCycles + deletedHistory + updatedClients;
      const details = `Reset Follow Up Management: Success (${deletedCycles} cycles deleted, ${deletedHistory} follow-up history deleted, ${updatedClients} clients returned to eligible reminder calculation). Visa Database master records preserved.`;
      await recordAudit('RESET_DATA', 'MODUL: FOLLOW UP MANAGEMENT', details);

      return {
        module: 'FOLLOW_UP_MANAGEMENT',
        processedCount: totalProcessed,
        details,
        timestamp: now,
      };
    } catch (err: any) {
      await recordAudit(
        'RESET_DATA',
        'MODUL: FOLLOW UP MANAGEMENT',
        `Reset Follow Up Management: Failed by ${adminActor.name} (${err.message || 'Unknown error'})`
      );
      throw err;
    }
  };

  // ==================== BULK ACTIONS (CHUNKED BATCH WITH PARTIAL FAILURE ISOLATION) ====================
  const runChunkedClientActions = async <T extends { id: string; label: string }>(
    items: T[],
    chunkSize: number,
    applyToBatch: (batch: ReturnType<typeof writeBatch>, item: T) => void
  ): Promise<BulkActionResult> => {
    const succeededIds: string[] = [];
    const succeededLabels: string[] = [];
    const failures: BulkActionItemError[] = [];

    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach((item) => applyToBatch(batch, item));

      try {
        await batch.commit();
        chunk.forEach((item) => {
          succeededIds.push(item.id);
          succeededLabels.push(item.label);
        });
      } catch {
        // Fallback per-item within failed chunk so partial success/failure is reported accurately
        for (const item of chunk) {
          try {
            const singleBatch = writeBatch(db);
            applyToBatch(singleBatch, item);
            await singleBatch.commit();
            succeededIds.push(item.id);
            succeededLabels.push(item.label);
          } catch (singleErr: any) {
            failures.push({
              id: item.id,
              label: item.label,
              reason: singleErr?.message || 'Gagal menulis ke Firestore.',
            });
          }
        }
      }
    }

    return {
      totalRequested: items.length,
      succeededCount: succeededIds.length,
      failedCount: failures.length,
      succeededIds,
      succeededLabels,
      failures,
    };
  };

  // 1. Bulk Update Clients (Edit Selected / Change Status / Change Sponsor / Change Rekanan)
  const bulkUpdateClients = async (
    clientIds: string[],
    fieldsToUpdate: Partial<VisaClient>,
    actionLabel = 'Bulk Edit'
  ): Promise<BulkActionResult> => {
    if (!isAdmin && !hasPermission('canEditClient')) {
      throw new Error('Anda tidak memiliki izin untuk mengedit data client.');
    }
    if (fieldsToUpdate.status !== undefined && !isAdmin && !hasPermission('canEditVisaStatus')) {
      throw new Error('Anda tidak memiliki izin untuk mengubah Status Visa.');
    }
    if (fieldsToUpdate.sponsor !== undefined && !isAdmin && !hasPermission('canEditSponsor')) {
      throw new Error('Anda tidak memiliki izin untuk mengubah Sponsor.');
    }
    if (fieldsToUpdate.service !== undefined && !isAdmin && !hasPermission('canEditService')) {
      throw new Error('Anda tidak memiliki izin untuk mengubah Service.');
    }
    if (fieldsToUpdate.staypermit !== undefined && !isAdmin && !hasPermission('canEditExpiryDate')) {
      throw new Error('Anda tidak memiliki izin untuk mengubah Tanggal Stay Permit.');
    }
    if (fieldsToUpdate.noPassport !== undefined && !isAdmin && !hasPermission('canEditPassportNo')) {
      throw new Error('Anda tidak memiliki izin untuk mengubah No Passport.');
    }

    const uniqueIds = Array.from(new Set(clientIds));
    const now = new Date().toISOString();
    const actorName = userProfile?.displayName || currentUser?.email || 'User';
    const actorUid = currentUser?.uid || '';

    const eligibleItems: { id: string; label: string; payload: Record<string, any> }[] = [];
    const preFailures: BulkActionItemError[] = [];

    uniqueIds.forEach((cid) => {
      const existing = clients.find((c) => c.id === cid);
      if (!existing) {
        preFailures.push({ id: cid, label: cid, reason: 'Client tidak ditemukan di Visa Database.' });
        return;
      }

      const payload: Record<string, any> = {
        ...fieldsToUpdate,
        updatedAt: now,
        updatedBy: actorName,
        updatedById: actorUid,
      };
      if (payload.date !== undefined) payload.date = normalizeDateString(payload.date);
      if (payload.noPassport !== undefined) payload.noPassport = String(payload.noPassport).trim();
      if (payload.clientPhone !== undefined) payload.clientPhone = String(payload.clientPhone || '').trim();
      if (payload.staypermit !== undefined) {
        const nextExp = normalizeDateString(payload.staypermit);
        payload.staypermit = nextExp;
        if (nextExp && nextExp !== normalizeDateString(existing.staypermit)) {
          if (existing.cycleStatus === 'CLOSED' || existing.cycleStatus === 'COMPLETED') {
            payload.cycleStatus = 'NOT_FOLLOWED_UP';
            payload.closedForExpiry = '';
            payload.closingReason = '';
          }
          if (existing.dismissedForExpiry) {
            payload.dismissedForExpiry = '';
            payload.dismissedReason = '';
          }
        }
      }

      eligibleItems.push({
        id: cid,
        label: `${existing.namaClient} (${existing.noPassport})`,
        payload,
      });
    });

    const batchRes = await runChunkedClientActions(eligibleItems, 100, (batch, item) => {
      batch.update(doc(db, 'visaClients', item.id), item.payload);
    });

    const finalResult: BulkActionResult = {
      totalRequested: uniqueIds.length,
      succeededCount: batchRes.succeededCount,
      failedCount: preFailures.length + batchRes.failedCount,
      succeededIds: batchRes.succeededIds,
      succeededLabels: batchRes.succeededLabels,
      failures: [...preFailures, ...batchRes.failures],
    };

    if (finalResult.succeededCount > 0) {
      const changedKeys = Object.keys(fieldsToUpdate).join(', ');
      await recordAudit(
        'BULK_EDIT_CLIENTS',
        `${finalResult.succeededCount} client (${actionLabel})`,
        `Updated fields [${changedKeys}] on ${finalResult.succeededCount}/${finalResult.totalRequested} selected clients.`
      );
    }

    return finalResult;
  };

  // 2. Bulk Delete Clients (Visa Database only — never deletes followUpHistory/followUpCycles unintentionally)
  const bulkDeleteClients = async (clientIds: string[]): Promise<BulkActionResult> => {
    if (!isAdmin && !hasPermission('canDeleteClient')) {
      throw new Error('Anda tidak memiliki izin untuk menghapus data client.');
    }

    const uniqueIds = Array.from(new Set(clientIds));
    const eligibleItems: { id: string; label: string }[] = [];
    const preFailures: BulkActionItemError[] = [];

    uniqueIds.forEach((cid) => {
      const existing = clients.find((c) => c.id === cid);
      if (!existing) {
        preFailures.push({ id: cid, label: cid, reason: 'Client tidak ditemukan.' });
        return;
      }
      eligibleItems.push({
        id: cid,
        label: `${existing.namaClient} (${existing.noPassport})`,
      });
    });

    const batchRes = await runChunkedClientActions(eligibleItems, 100, (batch, item) => {
      batch.delete(doc(db, 'visaClients', item.id));
    });

    const finalResult: BulkActionResult = {
      totalRequested: uniqueIds.length,
      succeededCount: batchRes.succeededCount,
      failedCount: preFailures.length + batchRes.failedCount,
      succeededIds: batchRes.succeededIds,
      succeededLabels: batchRes.succeededLabels,
      failures: [...preFailures, ...batchRes.failures],
    };

    if (finalResult.succeededCount > 0) {
      await recordAudit(
        'BULK_DELETE_CLIENTS',
        `${finalResult.succeededCount} client dihapus`,
        `Bulk deleted ${finalResult.succeededCount}/${finalResult.totalRequested} records from visaClients (related historical logs preserved).`
      );
    }

    return finalResult;
  };

  // 3. Bulk Move to Follow Up (Stay Permit Reminder -> Follow Up Management)
  const bulkMoveToFollowUp = async (clientIds: string[]): Promise<BulkActionResult> => {
    if (!isAdmin && !hasPermission('canAddFollowUp')) {
      throw new Error('Anda tidak memiliki izin untuk memindahkan client ke Follow Up Management.');
    }

    const uniqueIds = Array.from(new Set(clientIds));
    const now = new Date().toISOString();
    const todayWITA = getTodayWITAString();
    const csId = userProfile?.userId || currentUser?.uid || '';
    const csName = userProfile?.displayName || currentUser?.email || 'CS Agent';

    const eligibleItems: { id: string; label: string; client: VisaClient }[] = [];
    const preFailures: BulkActionItemError[] = [];

    uniqueIds.forEach((cid) => {
      const client = clients.find((c) => c.id === cid);
      if (!client) {
        preFailures.push({ id: cid, label: cid, reason: 'Client tidak ditemukan di Visa Database.' });
        return;
      }
      const hasActiveCycle =
        client.cycleStatus === 'IN_FOLLOW_UP' ||
        followUpCycles.some((cy) => cy.clientId === cid && cy.cycleStatus === 'IN_FOLLOW_UP');
      if (hasActiveCycle) {
        preFailures.push({
          id: cid,
          label: `${client.namaClient} (${client.noPassport})`,
          reason: 'Sudah memiliki siklus aktif di Follow Up Management (mencegah duplikasi).',
        });
        return;
      }
      eligibleItems.push({
        id: cid,
        label: `${client.namaClient} (${client.noPassport})`,
        client,
      });
    });

    // 3 writes per client -> chunk size 50 (150 ops per batch < 500 Firestore limit)
    const batchRes = await runChunkedClientActions(eligibleItems, 50, (batch, item) => {
      const { client } = item;
      const normalizedExpiry = normalizeDateString(client.staypermit);
      const cycleRef = doc(collection(db, 'followUpCycles'));
      const historyRef = doc(collection(db, 'followUpHistory'));
      const clientRef = doc(db, 'visaClients', client.id);

      const newCycle: FollowUpCycle = {
        id: cycleRef.id,
        clientId: client.id,
        cycleStatus: 'IN_FOLLOW_UP',
        followUpStatus: 'Pending Contact',
        firstFollowUpDate: todayWITA,
        movedToFollowUpAt: now,
        movedById: csId,
        movedByName: csName,
        assignedCsId: csId,
        assignedCsName: csName,
        lastContactedAt: '',
        nextFollowUpDate: '',
        clientResponse: '',
        remark: client.remark || '',
        stayPermitAtCycleStart: normalizedExpiry,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(cycleRef, newCycle);

      batch.update(clientRef, {
        cycleStatus: 'IN_FOLLOW_UP',
        activeCycleId: cycleRef.id,
        movedToFollowUpAt: now,
        firstFollowUpDate: todayWITA,
        assignedCsId: csId,
        assignedCsName: csName,
        statusFollowUp: 'Pending Contact',
        updatedAt: now,
        updatedBy: csName,
        updatedById: currentUser?.uid || '',
      });

      const initHistory: Omit<FollowUpRecord, 'id'> = {
        clientId: client.id,
        cycleId: cycleRef.id,
        clientName: client.namaClient || '',
        noPassport: client.noPassport || '',
        service: client.service || '',
        followUpDate: todayWITA,
        userId: csId,
        userName: csName,
        communicationMethod: 'Sistem',
        result: 'Dipindahkan secara massal dari Stay Permit Reminder',
        clientResponse: '',
        status: 'Pending Contact',
        remark: 'Client dipindahkan secara massal dari Stay Permit Reminder ke Follow Up Management (Status awal: Pending Contact).',
        nextFollowUpDate: '',
        createdAt: now,
      };
      batch.set(historyRef, initHistory);
    });

    const finalResult: BulkActionResult = {
      totalRequested: uniqueIds.length,
      succeededCount: batchRes.succeededCount,
      failedCount: preFailures.length + batchRes.failedCount,
      succeededIds: batchRes.succeededIds,
      succeededLabels: batchRes.succeededLabels,
      failures: [...preFailures, ...batchRes.failures],
    };

    if (finalResult.succeededCount > 0) {
      await recordAudit(
        'BULK_MOVE_TO_FOLLOW_UP',
        `${finalResult.succeededCount} client dipindahkan`,
        `Bulk moved ${finalResult.succeededCount}/${finalResult.totalRequested} clients to Follow Up Management by ${csName}.`
      );
    }

    return finalResult;
  };

  // 4. Bulk Dismiss Reminders (Stay Permit Reminder)
  const bulkDismissReminders = async (clientIds: string[], reason: string): Promise<BulkActionResult> => {
    if (!isAdmin && !hasPermission('canAddFollowUp') && !hasPermission('canEditClient')) {
      throw new Error('Anda tidak memiliki izin untuk mengabaikan (dismiss) reminder.');
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      throw new Error('Alasan dismiss reminder wajib diisi.');
    }

    const uniqueIds = Array.from(new Set(clientIds));
    const now = new Date().toISOString();
    const actorName = userProfile?.displayName || currentUser?.email || 'Staff';
    const actorUid = currentUser?.uid || '';

    const eligibleItems: { id: string; label: string; expiry: string }[] = [];
    const preFailures: BulkActionItemError[] = [];

    uniqueIds.forEach((cid) => {
      const client = clients.find((c) => c.id === cid);
      if (!client) {
        preFailures.push({ id: cid, label: cid, reason: 'Client tidak ditemukan di Visa Database.' });
        return;
      }
      const normExpiry = normalizeDateString(client.staypermit);
      if (!normExpiry) {
        preFailures.push({
          id: cid,
          label: `${client.namaClient} (${client.noPassport})`,
          reason: 'Tanggal Stay Permit tidak valid untuk di-dismiss.',
        });
        return;
      }
      eligibleItems.push({
        id: cid,
        label: `${client.namaClient} (${client.noPassport})`,
        expiry: normExpiry,
      });
    });

    const batchRes = await runChunkedClientActions(eligibleItems, 100, (batch, item) => {
      batch.update(doc(db, 'visaClients', item.id), {
        dismissedForExpiry: item.expiry,
        dismissedReason: cleanReason,
        dismissedAt: now,
        dismissedBy: actorName,
        updatedAt: now,
        updatedBy: actorName,
        updatedById: actorUid,
      });
    });

    const finalResult: BulkActionResult = {
      totalRequested: uniqueIds.length,
      succeededCount: batchRes.succeededCount,
      failedCount: preFailures.length + batchRes.failedCount,
      succeededIds: batchRes.succeededIds,
      succeededLabels: batchRes.succeededLabels,
      failures: [...preFailures, ...batchRes.failures],
    };

    if (finalResult.succeededCount > 0) {
      await recordAudit(
        'BULK_DISMISS_REMINDER',
        `${finalResult.succeededCount} reminder di-dismiss`,
        `Dismissed ${finalResult.succeededCount}/${finalResult.totalRequested} stay permit reminders by ${actorName}. Alasan: ${cleanReason}`
      );
    }

    return finalResult;
  };

  // 5. Bulk Update Follow Up (Status / Assign CS / Next Date / Bulk Notes / Close Selected)
  const bulkUpdateFollowUp = async (params: {
    clientIds: string[];
    status?: string;
    assignedCsId?: string;
    assignedCsName?: string;
    nextFollowUpDate?: string;
    note?: string;
    communicationMethod?: string;
    closingReason?: string;
    newStayPermitDate?: string;
    actionType: 'CHANGE_STATUS' | 'ASSIGN_CS' | 'SET_NEXT_DATE' | 'ADD_NOTES' | 'CLOSE_CYCLES';
  }): Promise<BulkActionResult> => {
    if (!isAdmin && !hasPermission('canAddFollowUp')) {
      throw new Error('Anda tidak memiliki izin untuk memperbarui Follow Up Management.');
    }

    const uniqueIds = Array.from(new Set(params.clientIds));
    const now = new Date().toISOString();
    const todayWITA = getTodayWITAString();
    const actorId = userProfile?.userId || currentUser?.uid || '';
    const actorName = userProfile?.displayName || currentUser?.email || 'CS Agent';

    const nextDateNorm = params.nextFollowUpDate ? normalizeDateString(params.nextFollowUpDate) : '';
    const newExpiryNorm = params.newStayPermitDate ? normalizeDateString(params.newStayPermitDate) : '';

    const eligibleItems: {
      id: string;
      label: string;
      client: VisaClient;
      cycle: FollowUpCycle | null;
    }[] = [];
    const preFailures: BulkActionItemError[] = [];

    uniqueIds.forEach((cid) => {
      const client = clients.find((c) => c.id === cid);
      if (!client) {
        preFailures.push({ id: cid, label: cid, reason: 'Client tidak ditemukan di Visa Database.' });
        return;
      }

      const activeCycle =
        followUpCycles.find(
          (cy) =>
            (client.activeCycleId && cy.id === client.activeCycleId) ||
            (cy.clientId === client.id && cy.cycleStatus === 'IN_FOLLOW_UP')
        ) ||
        followUpCycles.find((cy) => cy.clientId === client.id) ||
        null;

      if (params.actionType === 'CLOSE_CYCLES' && activeCycle?.cycleStatus === 'CLOSED') {
        preFailures.push({
          id: cid,
          label: `${client.namaClient} (${client.noPassport})`,
          reason: 'Siklus follow-up sudah berstatus Closed.',
        });
        return;
      }

      eligibleItems.push({
        id: cid,
        label: `${client.namaClient} (${client.noPassport})`,
        client,
        cycle: activeCycle,
      });
    });

    // 3 writes per client -> chunk size 50
    const batchRes = await runChunkedClientActions(eligibleItems, 50, (batch, item) => {
      const { client, cycle } = item;
      const cycleRef = cycle ? doc(db, 'followUpCycles', cycle.id) : doc(collection(db, 'followUpCycles'));
      const cycleId = cycleRef.id;
      const historyRef = doc(collection(db, 'followUpHistory'));
      const clientRef = doc(db, 'visaClients', client.id);

      const oldExpiry = normalizeDateString(client.staypermit);
      const effectiveStatus =
        params.actionType === 'CLOSE_CYCLES'
          ? 'Closed'
          : params.status || cycle?.followUpStatus || client.statusFollowUp || 'Pending Contact';

      const isCompletedRenewal = effectiveStatus === 'Completed';
      const isClosedStatus =
        params.actionType === 'CLOSE_CYCLES' ||
        effectiveStatus === 'Not Interested' ||
        effectiveStatus === 'Closed';

      const effectiveCsId = params.assignedCsId !== undefined ? params.assignedCsId : (cycle?.assignedCsId || client.assignedCsId || actorId);
      const effectiveCsName =
        params.assignedCsName !== undefined
          ? params.assignedCsName
          : (cycle?.assignedCsName || client.assignedCsName || actorName);

      const effectiveNextDate =
        isCompletedRenewal || isClosedStatus
          ? ''
          : params.actionType === 'SET_NEXT_DATE'
          ? nextDateNorm
          : (cycle?.nextFollowUpDate ?? client.nextFollowUpDate ?? '');

      let historyRemark = (params.note || '').trim();
      if (!historyRemark) {
        if (params.actionType === 'ASSIGN_CS') {
          historyRemark = `Penanggung jawab CS diubah secara massal ke ${effectiveCsName}.`;
        } else if (params.actionType === 'SET_NEXT_DATE') {
          historyRemark = `Jadwal follow-up berikutnya diatur massal ke ${effectiveNextDate}.`;
        } else if (params.actionType === 'CLOSE_CYCLES') {
          historyRemark = (params.closingReason || 'Siklus follow-up ditutup secara massal.').trim();
        } else {
          historyRemark = `Status follow-up diperbarui massal menjadi "${effectiveStatus}".`;
        }
      }

      // 1. Append immutable history record (never overwrite previous records)
      const historyRecord: Omit<FollowUpRecord, 'id'> = {
        clientId: client.id,
        cycleId,
        clientName: client.namaClient || '',
        noPassport: client.noPassport || '',
        service: client.service || '',
        followUpDate: todayWITA,
        userId: actorId,
        userName: actorName,
        communicationMethod: params.communicationMethod || (params.actionType === 'ADD_NOTES' ? 'Catatan Massal' : 'Sistem (Bulk)'),
        result: effectiveStatus,
        clientResponse: cycle?.clientResponse || client.clientResponse || '',
        status: effectiveStatus,
        remark: historyRemark,
        nextFollowUpDate: effectiveNextDate,
        createdAt: now,
      };
      batch.set(historyRef, historyRecord);

      // 2. Update or create cycle + update visaClients
      if (isCompletedRenewal) {
        const finalExpiry = newExpiryNorm || oldExpiry;
        batch.set(
          cycleRef,
          {
            id: cycleId,
            clientId: client.id,
            cycleStatus: 'COMPLETED',
            followUpStatus: 'Completed',
            firstFollowUpDate: cycle?.firstFollowUpDate || client.firstFollowUpDate || todayWITA,
            movedToFollowUpAt: cycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
            assignedCsId: effectiveCsId,
            assignedCsName: effectiveCsName,
            lastContactedAt: todayWITA,
            nextFollowUpDate: '',
            remark: historyRemark,
            stayPermitAtCycleStart: cycle?.stayPermitAtCycleStart || oldExpiry,
            completedAt: now,
            newStayPermitExpiry: finalExpiry,
            createdAt: cycle?.createdAt || now,
            updatedAt: now,
          },
          { merge: true }
        );

        batch.update(clientRef, {
          staypermit: finalExpiry,
          statusFollowUp: 'Completed',
          cycleStatus: 'NOT_FOLLOWED_UP',
          activeCycleId: '',
          lastFollowUpDate: todayWITA,
          lastContactedAt: todayWITA,
          nextFollowUpDate: '',
          assignedCsId: effectiveCsId,
          assignedCsName: effectiveCsName,
          remark: historyRemark,
          renewalCompletedForExpiry: oldExpiry,
          closedForExpiry: '',
          closingReason: '',
          updatedAt: now,
          updatedBy: actorName,
          updatedById: currentUser?.uid || '',
        });
      } else if (isClosedStatus) {
        const reason =
          params.actionType === 'ADD_NOTES'
            ? (cycle?.closingReason || client.closingReason || historyRemark).trim()
            : (params.closingReason || historyRemark).trim();
        batch.set(
          cycleRef,
          {
            id: cycleId,
            clientId: client.id,
            cycleStatus: 'CLOSED',
            followUpStatus: effectiveStatus,
            firstFollowUpDate: cycle?.firstFollowUpDate || client.firstFollowUpDate || todayWITA,
            movedToFollowUpAt: cycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
            assignedCsId: effectiveCsId,
            assignedCsName: effectiveCsName,
            lastContactedAt: cycle?.lastContactedAt || todayWITA,
            nextFollowUpDate: '',
            remark: historyRemark,
            closingReason: reason,
            stayPermitAtCycleStart: cycle?.stayPermitAtCycleStart || oldExpiry,
            closedAt: now,
            createdAt: cycle?.createdAt || now,
            updatedAt: now,
          },
          { merge: true }
        );

        batch.update(clientRef, {
          statusFollowUp: effectiveStatus,
          cycleStatus: 'CLOSED',
          activeCycleId: '',
          lastFollowUpDate: todayWITA,
          lastContactedAt: cycle?.lastContactedAt || todayWITA,
          nextFollowUpDate: '',
          assignedCsId: effectiveCsId,
          assignedCsName: effectiveCsName,
          closingReason: reason,
          closedForExpiry: oldExpiry,
          remark: historyRemark,
          updatedAt: now,
          updatedBy: actorName,
          updatedById: currentUser?.uid || '',
        });
      } else {
        const clientUpdates: Record<string, any> = {
          cycleStatus: 'IN_FOLLOW_UP',
          activeCycleId: cycleId,
          firstFollowUpDate: cycle?.firstFollowUpDate || client.firstFollowUpDate || todayWITA,
          movedToFollowUpAt: cycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
          statusFollowUp: effectiveStatus,
          assignedCsId: effectiveCsId,
          assignedCsName: effectiveCsName,
          nextFollowUpDate: effectiveNextDate,
          updatedAt: now,
          updatedBy: actorName,
          updatedById: currentUser?.uid || '',
        };
        if (params.note?.trim()) {
          clientUpdates.remark = params.note.trim();
          clientUpdates.lastContactedAt = todayWITA;
          clientUpdates.lastFollowUpDate = todayWITA;
        }

        batch.set(
          cycleRef,
          {
            id: cycleId,
            clientId: client.id,
            cycleStatus: 'IN_FOLLOW_UP',
            followUpStatus: effectiveStatus,
            firstFollowUpDate: cycle?.firstFollowUpDate || client.firstFollowUpDate || todayWITA,
            movedToFollowUpAt: cycle?.movedToFollowUpAt || client.movedToFollowUpAt || now,
            assignedCsId: effectiveCsId,
            assignedCsName: effectiveCsName,
            lastContactedAt: params.note?.trim() ? todayWITA : (cycle?.lastContactedAt || ''),
            nextFollowUpDate: effectiveNextDate,
            remark: params.note?.trim() || cycle?.remark || client.remark || '',
            stayPermitAtCycleStart: cycle?.stayPermitAtCycleStart || oldExpiry,
            createdAt: cycle?.createdAt || now,
            updatedAt: now,
          },
          { merge: true }
        );

        batch.update(clientRef, clientUpdates);
      }
    });

    const finalResult: BulkActionResult = {
      totalRequested: uniqueIds.length,
      succeededCount: batchRes.succeededCount,
      failedCount: preFailures.length + batchRes.failedCount,
      succeededIds: batchRes.succeededIds,
      succeededLabels: batchRes.succeededLabels,
      failures: [...preFailures, ...batchRes.failures],
    };

    if (finalResult.succeededCount > 0) {
      await recordAudit(
        params.actionType === 'CLOSE_CYCLES' ? 'BULK_CLOSE_FOLLOW_UP' : 'BULK_UPDATE_FOLLOW_UP',
        `${finalResult.succeededCount} client follow-up`,
        `Action: ${params.actionType} by ${actorName}. Processed ${finalResult.succeededCount}/${finalResult.totalRequested}.`
      );
    }

    return finalResult;
  };

  return (
    <DataContext.Provider
      value={{
        clients,
        followUpCycles,
        masterData,
        reminderSettings,
        visaServices,
        followUps,
        auditLogs,
        staffUsers,
        loading,
        addClient,
        updateClient,
        deleteClient,
        bulkUpdateClients,
        bulkDeleteClients,
        getMasterOptions,
        addMasterItem,
        updateMasterItem,
        deleteMasterItem,
        addVisaService,
        updateVisaService,
        deleteVisaService,
        addReminderSetting,
        updateReminderSetting,
        moveToFollowUp,
        bulkMoveToFollowUp,
        bulkDismissReminders,
        addFollowUp,
        bulkUpdateFollowUp,
        batchImportClients,
        getReminderInfo,
        activeReminders,
        resetVisaDatabase,
        resetStayPermitReminder,
        resetFollowUpManagement,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
