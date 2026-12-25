/**
 * NexaHub Pro Service: Depo Air Minum RO & FMCG Dual-Type Distribution
 * Manages dual-type logistics, physical gallon asset conservation, and 3-bucket tempo aging.
 */

import {
  NexaProductItem,
  NexaPartnerProfile,
  InvoiceTempoItem,
  PhysicalGallonMovementRecord,
  DriverRevisitPayload,
  DriverRevisitResult,
  AgingBucketSummary,
  PhysicalGallonInventorySummary,
  WaterProductSku,
  FmcgProductSku,
} from '../types/nexaHubDistribution';

export const INITIAL_NEXA_PRODUCTS: NexaProductItem[] = [];

export const INITIAL_NEXA_PARTNERS: NexaPartnerProfile[] = [];

export const INITIAL_INVOICES_TEMPO: InvoiceTempoItem[] = [];

export const INITIAL_GALLON_MOVEMENTS: PhysicalGallonMovementRecord[] = [];

class NexaWaterFmcgService {
  private products: NexaProductItem[] = [...INITIAL_NEXA_PRODUCTS];
  private partners: NexaPartnerProfile[] = [...INITIAL_NEXA_PARTNERS];
  private invoices: InvoiceTempoItem[] = [...INITIAL_INVOICES_TEMPO];
  private gallonMovements: PhysicalGallonMovementRecord[] = [...INITIAL_GALLON_MOVEMENTS];

  // Conservation counts: Total physical assets in circulation
  private totalPhysicalAssets: number = 0;
  private damagedAfkirGallons: number = 0;

  public getProducts(): NexaProductItem[] {
    return [...this.products];
  }

  public getPartners(): NexaPartnerProfile[] {
    return [...this.partners];
  }

  public getInvoices(): InvoiceTempoItem[] {
    return [...this.invoices];
  }

  public getGallonMovements(): PhysicalGallonMovementRecord[] {
    return [...this.gallonMovements];
  }

  /**
   * Menghitung aging piutang 3-bucket:
   * 1. 0-7 hari: Lancar
   * 2. 8-14 hari: Jatuh Tempo
   * 3. >14 hari: Menunggak
   */
  public calculateAgingBuckets(customInvoices?: InvoiceTempoItem[]): AgingBucketSummary {
    const list = customInvoices || this.invoices;
    const unpaid = list.filter((inv) => inv.remainingBalance > 0);

    let amount0_7 = 0;
    let count0_7 = 0;

    let amount8_14 = 0;
    let count8_14 = 0;

    let amountGt14 = 0;
    let countGt14 = 0;

    unpaid.forEach((inv) => {
      if (inv.daysElapsed <= 7) {
        amount0_7 += inv.remainingBalance;
        count0_7 += 1;
      } else if (inv.daysElapsed <= 14) {
        amount8_14 += inv.remainingBalance;
        count8_14 += 1;
      } else {
        amountGt14 += inv.remainingBalance;
        countGt14 += 1;
      }
    });

    const total = amount0_7 + amount8_14 + amountGt14;

    return {
      bucket0_7: {
        label: '0-7 Hari (Lancar)',
        totalAmount: amount0_7,
        invoiceCount: count0_7,
        percentage: total > 0 ? Math.round((amount0_7 / total) * 100) : 0,
      },
      bucket8_14: {
        label: '8-14 Hari (Jatuh Tempo)',
        totalAmount: amount8_14,
        invoiceCount: count8_14,
        percentage: total > 0 ? Math.round((amount8_14 / total) * 100) : 0,
      },
      bucketGt14: {
        label: '>14 Hari (Menunggak)',
        totalAmount: amountGt14,
        invoiceCount: countGt14,
        percentage: total > 0 ? Math.round((amountGt14 / total) * 100) : 0,
      },
      totalReceivables: total,
      totalInvoices: unpaid.length,
    };
  }

  /**
   * Menghitung konservasi fisik tabung galon depo
   */
  public getPhysicalGallonSummary(): PhysicalGallonInventorySummary {
    const heldByPartners = this.partners.reduce(
      (acc, p) => acc + (p.holdingEmptyGallonDebt || 0),
      0
    );
    const onFleetVehicles = 160; // Tabung on-board 3 armada (Carry, GranMax, Viar)
    const depoWarehouseStock = Math.max(
      0,
      this.totalPhysicalAssets - heldByPartners - onFleetVehicles - this.damagedAfkirGallons
    );

    return {
      depoWarehouseStock,
      onFleetVehicles,
      heldByPartners,
      damagedOrScrapped: this.damagedAfkirGallons,
      totalPhysicalAssetCount: this.totalPhysicalAssets,
    };
  }

  /**
   * Re-Visit Driver Kunjungan:
   * 1. Catat drop galon isi (RO 19L / mineral) + sembako (beras, telur, minyak)
   * 2. Tarik galon kosong
   * 3. Pelunasan nota tempo sebelumnya (opsional)
   * 4. Perbarui sirkulasi fisik tabung & buku besar piutang
   */
  public executeDriverRevisit(payload: DriverRevisitPayload): DriverRevisitResult {
    const partnerIndex = this.partners.findIndex((p) => p.id === payload.partnerId);
    if (partnerIndex === -1) {
      return {
        success: false,
        message: 'Toko mitra tidak ditemukan.',
        revisitTransactionId: '',
        newOrderTotal: 0,
        previousPaymentRecorded: 0,
        netCashCollected: 0,
        netGallonShift: 0,
        updatedPartnerHoldingGallons: 0,
        updatedPartnerReceivable: 0,
      };
    }

    const partner = this.partners[partnerIndex];

    // 1. Hitung total nilai belanja baru (Water + FMCG)
    const waterTotal = payload.waterDrops.reduce((acc, i) => acc + i.qty * i.unitPrice, 0);
    const fmcgTotal = payload.fmcgDrops.reduce((acc, i) => acc + i.qty * i.unitPrice, 0);
    const newOrderTotal = waterTotal + fmcgTotal;

    // Hitung total galon isi 19L yang turun
    const totalGallons19LOut = payload.waterDrops
      .filter((i) => i.sku === 'GALLON_RO_19L' || i.sku === 'GALLON_19L')
      .reduce((acc, i) => acc + i.qty, 0);

    // 2. Sirkulasi galon fisik
    const netGallonShift = totalGallons19LOut - (payload.emptyGallonRetrieved || 0);
    const newHoldingDebt = Math.max(0, partner.holdingEmptyGallonDebt + netGallonShift);

    // 3. Pelunasan faktur tempo sebelumnya jika ada
    let previousPaymentRecorded = 0;
    if (
      payload.previousInvoiceIdToSettle &&
      payload.previousInvoicePaymentAmount &&
      payload.previousInvoicePaymentAmount > 0
    ) {
      const invIdx = this.invoices.findIndex((inv) => inv.id === payload.previousInvoiceIdToSettle);
      if (invIdx !== -1) {
        const inv = this.invoices[invIdx];
        const payVal = Math.min(inv.remainingBalance, payload.previousInvoicePaymentAmount);
        inv.paidAmount += payVal;
        inv.remainingBalance -= payVal;
        if (inv.remainingBalance <= 0) {
          inv.status = 'LUNAS';
        }
        previousPaymentRecorded = payVal;
      }
    }

    // 4. Pembayaran order baru & mutasi piutang
    let cashPaidForNewOrder = payload.cashPaidForNewOrder || 0;
    let createdInvoiceId: string | undefined = undefined;

    if (payload.newInvoicePaymentMethod === 'TEMPO_BON') {
      const newInvoiceNumber = `INV/${new Date().getFullYear()}/${Date.now().toString().slice(-4)}`;
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + (partner.tenorDaysAllowed || 14));

      const newInvoice: InvoiceTempoItem = {
        id: `INV-${Date.now().toString().slice(-6)}`,
        invoiceNumber: newInvoiceNumber,
        partnerId: partner.id,
        partnerName: partner.name,
        partnerType: partner.partnerType,
        assignedSalesId: partner.assignedSalesId,
        invoiceDate: new Date().toISOString().slice(0, 10),
        dueDate: dueDate.toISOString().slice(0, 10),
        tenorDays: partner.tenorDaysAllowed || 14,
        totalAmount: newOrderTotal,
        paidAmount: cashPaidForNewOrder,
        remainingBalance: Math.max(0, newOrderTotal - cashPaidForNewOrder),
        daysElapsed: 0,
        bucket: 'BUCKET_0_7_LANCAR',
        status: newOrderTotal - cashPaidForNewOrder <= 0 ? 'LUNAS' : 'LANCAR',
        waterSummary: payload.waterDrops.map((w) => `${w.qty} ${w.sku}`).join(', ') || 'Nihil',
        fmcgSummary: payload.fmcgDrops.map((f) => `${f.qty} ${f.sku}`).join(', ') || 'Nihil',
        filledGallonsOut: totalGallons19LOut,
        emptyGallonsRetrieved: payload.emptyGallonRetrieved,
        proofPhotoUrl: payload.proofPhotoUrl,
        recipientNameAndRole: payload.recipientNameAndRole,
        goodsReceivedConfirmed: payload.goodsReceivedConfirmed,
        bankTransferRef: payload.bankTransferRef,
        transferProofUrl: payload.transferProofUrl,
        hasPodProof: Boolean(payload.proofPhotoUrl || payload.transferProofUrl),
      };

      this.invoices.unshift(newInvoice);
      createdInvoiceId = newInvoice.id;
      partner.currentReceivableBalance += newInvoice.remainingBalance;
    } else {
      cashPaidForNewOrder = newOrderTotal;
    }

    // Kurangi piutang toko sebesar pembayaran nota lama
    partner.currentReceivableBalance = Math.max(
      0,
      partner.currentReceivableBalance - previousPaymentRecorded
    );
    partner.holdingEmptyGallonDebt = newHoldingDebt;

    // 5. Catat Log Pergerakan Tabung Galon Fisik
    const movementRecord: PhysicalGallonMovementRecord = {
      id: `MOV-${Date.now().toString().slice(-5)}`,
      partnerId: partner.id,
      partnerName: partner.name,
      driverId: payload.driverId,
      driverName: payload.driverName,
      timestamp: `${new Date().toLocaleDateString('id-ID')} ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WITA`,
      filledOut: totalGallons19LOut,
      emptyReturned: payload.emptyGallonRetrieved,
      netShift: netGallonShift,
      holdingBalanceAfter: newHoldingDebt,
      depositRatePerGallon: 35000,
      bottleCondition: 'BAGUS',
      notes: payload.notes || `Re-visit supir ${payload.driverName}`,
    };
    this.gallonMovements.unshift(movementRecord);

    const netCashCollected = cashPaidForNewOrder + previousPaymentRecorded;

    return {
      success: true,
      message: `Re-visit berhasil dicatat! Turun ${totalGallons19LOut} galon, tarik ${payload.emptyGallonRetrieved} tabung kosong. Setoran supir: Rp ${netCashCollected.toLocaleString('id-ID')}`,
      revisitTransactionId: `REV-${Date.now().toString().slice(-6)}`,
      newOrderTotal,
      previousPaymentRecorded,
      netCashCollected,
      netGallonShift,
      updatedPartnerHoldingGallons: newHoldingDebt,
      updatedPartnerReceivable: partner.currentReceivableBalance,
      createdInvoiceId,
    };
  }

  /**
   * Pelunasan faktur tempo oleh kasir / admin
   */
  public settleInvoicePayment(
    invoiceId: string,
    amount: number,
    paymentMethod: string,
    collectedByDriverName: string = 'Kasir Depo'
  ): boolean {
    const inv = this.invoices.find((i) => i.id === invoiceId);
    if (!inv || inv.remainingBalance <= 0) return false;

    const payment = Math.min(inv.remainingBalance, amount);
    inv.paidAmount += payment;
    inv.remainingBalance -= payment;

    if (inv.remainingBalance <= 0) {
      inv.status = 'LUNAS';
    }

    // Update partner profile receivable
    const partner = this.partners.find((p) => p.id === inv.partnerId);
    if (partner) {
      partner.currentReceivableBalance = Math.max(0, partner.currentReceivableBalance - payment);
    }

    return true;
  }
}

export const nexaWaterFmcgService = new NexaWaterFmcgService();
