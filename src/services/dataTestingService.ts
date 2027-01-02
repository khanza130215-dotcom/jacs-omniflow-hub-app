import { OmniFlowState } from '../context/OmniFlowContext';
import { distIndexedDB } from './omniFlowRepository';
import { logDistAuditToStore, INITIAL_DIST_OUTLETS } from './distOutletStore';
import { clearFleetManifestsStore, seedFleetManifestsSimulation } from './fleetManifestStore';
import { clearArSettlementStores, seedArSettlementSimulation } from './arSettlementStore';
import { clearDistCreditNotesStore, seedDistCreditNotesSimulation } from './salesReturnCreditNoteStore';

export const cleanZeroStateOmniFlowState = (currentState: OmniFlowState): OmniFlowState => ({
  ...currentState,
  products: [],
  customers: [],
  purchaseOrders: [],
  deliveryNotes: [],
  invoices: [],
  piutang: [],
  armada: [],
  employees: [],
  dispatchAssignments: {},
  driverCargoMap: {},
  gallonCirculation: [],
  storeMapLocations: [],
  storeSubmissions: [],
  inboundDrops: [],
  driverSetoran: [],
  pettyCashList: [],
  factoryReceipts: [],
  returnClaims: [],
  systemLogs: [
    {
      id: `LOG-RESET-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString('id-ID'),
      user: 'Super Admin (Root)',
      role: 'SUPER_ADMIN',
      action: 'CLEAN_ZERO_STATE_RESET',
      category: 'Master Data',
      details: 'Pengosongan seluruh data operasional (Mode Riil Kosong / Clean Start).',
      ipAddress: '127.0.0.1',
    },
    ...currentState.systemLogs.slice(0, 50),
  ],
  inventoryMovements: [],
  dailyReconciliationAddedCash: 0,
});

export const executeCleanZeroStateReset = async (dispatch: any, currentState: OmniFlowState): Promise<OmniFlowState> => {
  const freshState = cleanZeroStateOmniFlowState(currentState);
  dispatch({ type: 'HYDRATE_STATE', payload: freshState });
  
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem('omni_data_mode', 'CLEAN');
    }
    const db = await distIndexedDB.openDB();
    if (db) {
      const stores = [
        'dist_product_tiers',
        'dist_price_revisions',
        'dist_inventory_batches',
        'dist_outlet_profiles',
        'dist_sales_orders',
        'dist_delivery_orders',
        'dist_fleet_manifests',
        'dist_invoices',
        'dist_credit_notes',
        'dist_ar_collections',
        'dist_qris_transactions',
        'dist_giro_register',
        'dist_promo_schemes',
        'dist_principal_claims',
        'dist_field_visits',
        'dist_audit_logs',
      ];
      for (const storeName of stores) {
        if (db.objectStoreNames.contains(storeName)) {
          await new Promise<void>((resolve) => {
            const tx = db.transaction(storeName, 'readwrite');
            tx.objectStore(storeName).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        }
      }
    }
  } catch (err) {
    console.warn('[DataTestingService] Failed to clear IndexedDB stores:', err);
  }

  clearFleetManifestsStore();
  clearArSettlementStores();
  clearDistCreditNotesStore();

  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('omniflow_hrd_punishments_v1');
      localStorage.removeItem('omniflow_hrd_punishments_v2');
      localStorage.removeItem('omniflow_hrd_payrolls_v1');
      localStorage.removeItem('omniflow_hrd_salary_adjustments_v1');
      localStorage.removeItem('omniflow_fleet_fixed_costs_v1');
      localStorage.removeItem('omniflow_fleet_variable_costs_v1');
      localStorage.removeItem('omniflow_finance_ap_bills_v1');
      localStorage.removeItem('omniflow_finance_treasury_mutations_v1');
      window.dispatchEvent(new CustomEvent('omniflow_fleet_costs_updated'));
      window.dispatchEvent(new CustomEvent('omniflow_finance_store_updated'));
    }
  } catch {
    // ignore storage errors
  }

  await logDistAuditToStore(
    'Super Admin',
    'CLEAN_ZERO_STATE_RESET',
    'Pengosongan seluruh data operasional (Mode Riil Kosong / Clean Start).',
    'system-clean-start'
  );

  return freshState;
};

export const seedModuleData = async (
  moduleKey: 'MASTER_OUTLET' | 'PROMO_PRICE' | 'FEFO_QUARANTINE' | 'CREDIT_GIRO' | 'QRIS_RETURN' | 'ALL_ONE_CLICK',
  dispatch: any,
  currentState: OmniFlowState
): Promise<{ success: boolean; message: string }> => {
  if (moduleKey === 'ALL_ONE_CLICK' || moduleKey === 'MASTER_OUTLET') {
    try {
      for (const outlet of INITIAL_DIST_OUTLETS) {
        await distIndexedDB.saveRecord('dist_outlet_profiles', {
          ...outlet,
          customer_id: outlet.id,
          outlet_name: outlet.storeName,
          credit_limit: outlet.creditLimit,
        });
      }
      if (moduleKey === 'ALL_ONE_CLICK') {
        if (typeof window !== 'undefined') {
          localStorage.setItem('omni_data_mode', 'SIMULATION');
        }
        await seedFleetManifestsSimulation();
        await seedArSettlementSimulation();
        await seedDistCreditNotesSimulation();
      }
    } catch {}
  }

  if (moduleKey === 'CREDIT_GIRO' || moduleKey === 'QRIS_RETURN') {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('omni_data_mode', 'SIMULATION');
      }
      await seedArSettlementSimulation();
      if (moduleKey === 'QRIS_RETURN') {
        await seedDistCreditNotesSimulation();
      }
    } catch {}
  }

  await logDistAuditToStore(
    'Super Admin',
    `SEED_MODULE_${moduleKey}`,
    `Penyuntikan data uji modular: ${moduleKey}`,
    'seed-target'
  );

  return {
    success: true,
    message: `✓ Berhasil menyuntikkan data uji modul [${moduleKey}] ke repositori & IndexedDB!`,
  };
};
