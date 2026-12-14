const STORAGE_KEY = 'julio_prestamos_web_data_v1';

function formatCurrency(num, includeDecimals = true) {
  const n = Number(num) || 0;
  return 'RD$ ' + n.toLocaleString('es-DO', {
    minimumFractionDigits: includeDecimals ? 2 : 0,
    maximumFractionDigits: 2
  });
}

function formatDate(dateInput, formatType = 'medium') {
  if (!dateInput) return '--';
  const d = (dateInput instanceof Date) ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);

  if (formatType === 'short') {
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  if (formatType === 'medium') {
    return d.toLocaleDateString('es-DO', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return d.toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric' });
}

function getRelativeDate(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split('T')[0];
}

function getSeedData() {
  return {
    config: {
      appName: 'Julio Préstamos',
      currency: 'RD$',
      adminName: 'Julio'
    },
    paymentMethods: [
      {
        id: 'pm_efectivo',
        name: 'Efectivo en Mano',
        type: 'efectivo',
        icon: 'payments',
        details: 'Cobro directo / Ruta personal',
        isDefault: true
      },
      {
        id: 'pm_banreservas',
        name: 'Transferencia Banreservas',
        type: 'transferencia',
        icon: 'account_balance',
        details: 'Cuenta Banreservas',
        isDefault: false
      },
      {
        id: 'pm_popular',
        name: 'Transferencia Banco Popular',
        type: 'transferencia',
        icon: 'account_balance',
        details: 'Cuenta Banco Popular',
        isDefault: false
      },
      {
        id: 'pm_bhd',
        name: 'Transferencia Banco BHD',
        type: 'transferencia',
        icon: 'account_balance',
        details: 'Cuenta Banco BHD',
        isDefault: false
      }
    ],
    borrowers: [],
    loans: [],
    paymentsHistory: []
  };
}

class LoanLedgerStore {
  constructor() {
    this.state = this.loadState();
  }

  loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn('Error reading from localStorage:', e);
    }
    const initial = getSeedData();
    this.saveState(initial);
    return initial;
  }

  saveState(stateToSave) {
    const s = stateToSave || this.state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (e) {
      console.error('Error saving to localStorage:', e);
    }
  }

  resetToDefaults() {
    this.state = getSeedData();
    this.saveState(this.state);
    return this.state;
  }

  formatAndCleanApp() {
    return this.resetToDefaults();
  }

  getMetrics() {
    let totalPrestado = 0;
    let totalCobrado = 0;
    let saldoPorCobrar = 0;
    let totalIntereses = 0;
    let totalEnMora = 0;

    const todayStr = getRelativeDate(0);

    (this.state.loans || []).forEach(loan => {
      totalPrestado += Number(loan.principalAmount) || 0;
      totalIntereses += Number(loan.totalInterest) || 0;

      (loan.installments || []).forEach(inst => {
        const amt = Number(inst.amount) || 0;
        const paidAmt = Number(inst.paidAmount) || 0;
        const fee = Number(inst.lateFee) || 0;
        if (inst.status === 'pagado') {
          totalCobrado += amt + fee;
        } else {
          totalCobrado += paidAmt;
          const pendingOnInst = Math.max(0, amt - paidAmt) + fee;
          saldoPorCobrar += pendingOnInst;
          if (inst.dueDate < todayStr || inst.status === 'atrasado') {
            totalEnMora += pendingOnInst;
          }
        }
      });
    });

    const totalCarteraProyectada = totalCobrado + saldoPorCobrar;
    const porcentajeRecuperacion = totalCarteraProyectada > 0
      ? Math.round((totalCobrado / totalCarteraProyectada) * 100)
      : 0;

    return {
      totalPrestado,
      saldoPorCobrar,
      totalCobrado,
      totalIntereses,
      totalEnMora,
      porcentajeRecuperacion,
      activeLoansCount: (this.state.loans || []).filter(l => l.status !== 'liquidado').length,
      borrowersCount: (this.state.borrowers || []).length
    };
  }

  getAllUpcomingInstallments() {
    const list = [];
    const todayStr = getRelativeDate(0);

    (this.state.loans || []).forEach(loan => {
      (loan.installments || []).forEach(inst => {
        if (inst.status !== 'pagado') {
          let category = 'semana';
          if (inst.dueDate === todayStr || inst.status === 'hoy' || inst.status === 'proxima') {
            category = 'hoy';
          } else if (new Date(inst.dueDate) < new Date(todayStr) || inst.status === 'atrasado') {
            category = 'atrasado';
          }

          const remainingOnInst = Math.max(0, (Number(inst.amount) || 0) - (Number(inst.paidAmount) || 0));
          list.push({
            loanId: loan.id,
            contractNumber: loan.contractNumber || loan.id,
            borrowerName: loan.borrowerName,
            borrowerInitials: loan.borrowerInitials || (loan.borrowerName ? loan.borrowerName.substring(0, 2).toUpperCase() : 'CL'),
            borrowerDocument: loan.borrowerDocument,
            installmentNumber: inst.number,
            totalInstallments: loan.termCount,
            dueDate: inst.dueDate,
            amount: remainingOnInst,
            originalAmount: inst.amount,
            paidAmount: inst.paidAmount || 0,
            lateFee: inst.lateFee || 0,
            capital: inst.capital,
            interest: inst.interest,
            status: inst.status,
            category: category
          });
        }
      });
    });

    return list.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  }

  getLoanById(id) {
    return (this.state.loans || []).find(l => l.id === id || l.contractNumber === id);
  }

  getBorrowerById(id) {
    return (this.state.borrowers || []).find(b => b.id === id);
  }

  addBorrower(data) {
    const nameStr = (data.name || '').trim();
    const initials = nameStr
      .split(' ')
      .map(part => part[0])
      .filter(Boolean)
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'CL';

    const newBorrower = {
      id: 'CLI-' + Math.floor(10000 + Math.random() * 89999),
      name: nameStr,
      initials: initials,
      document: (data.document || '').trim() || '402-0000000-0',
      phone: (data.phone || '').trim() || '+1 (809) 000-0000',
      address: (data.address || '').trim() || 'República Dominicana',
      occupation: (data.occupation || '').trim() || 'Comercio / Particular',
      notes: (data.notes || '').trim()
    };

    if (!this.state.borrowers) this.state.borrowers = [];
    this.state.borrowers.unshift(newBorrower);
    this.saveState();
    return newBorrower;
  }

  updateBorrower(id, data) {
    const b = this.getBorrowerById(id);
    if (!b) return null;
    if (data.name && data.name.trim()) {
      b.name = data.name.trim();
      b.initials = b.name.split(' ').map(p => p[0]).filter(Boolean).join('').substring(0, 2).toUpperCase() || 'CL';
    }
    if (data.document !== undefined) b.document = data.document.trim();
    if (data.phone !== undefined) b.phone = data.phone.trim();
    if (data.address !== undefined) b.address = data.address.trim();
    if (data.occupation !== undefined) b.occupation = data.occupation.trim();
    if (data.notes !== undefined) b.notes = data.notes.trim();

    (this.state.loans || []).forEach(l => {
      if (l.borrowerId === id) {
        l.borrowerName = b.name;
        l.borrowerInitials = b.initials;
        l.borrowerDocument = b.document;
      }
    });

    this.saveState();
    return b;
  }

  deleteBorrower(id) {
    this.state.borrowers = (this.state.borrowers || []).filter(b => b.id !== id);
    this.state.loans = (this.state.loans || []).filter(l => l.borrowerId !== id);
    this.saveState();
    return true;
  }

  addPaymentMethod(data) {
    const id = 'pm_' + Date.now();
    let icon = 'payments';
    if (data.type === 'transferencia') icon = 'account_balance';

    const newMethod = {
      id: id,
      name: data.name.trim(),
      type: data.type || 'efectivo',
      icon: icon,
      details: data.details ? data.details.trim() : '',
      isDefault: false
    };

    if (!this.state.paymentMethods) {
      this.state.paymentMethods = [];
    }

    this.state.paymentMethods.push(newMethod);
    this.saveState();
    return newMethod;
  }

  deletePaymentMethod(id) {
    if (!this.state.paymentMethods) return false;
    this.state.paymentMethods = this.state.paymentMethods.filter(pm => pm.id !== id);
    this.saveState();
    return true;
  }

  createLoan(data) {
    let borrower = (this.state.borrowers || []).find(b => b.id === data.borrowerId);
    if (!borrower) {
      throw new Error('Debes seleccionar o crear a la persona antes de registrar el préstamo.');
    }

    const loanId = 'LN-' + Math.floor(1000 + Math.random() * 9000);
    const contractNumber = loanId;
    const installments = [];

    const principal = Number(data.principalAmount);
    const ratePercent = Number(data.totalInterestRate);
    const terms = parseInt(data.termCount, 10);
    const freq = data.frequency || 'Quincenal';

    const totalInterest = Math.round(principal * (ratePercent / 100) * 100) / 100;
    const totalPayable = principal + totalInterest;
    const installmentValue = Math.round((totalPayable / terms) * 100) / 100;
    const capitalPerInstallment = Math.round((principal / terms) * 100) / 100;
    const interestPerInstallment = Math.round((totalInterest / terms) * 100) / 100;

    const isRunning = Boolean(data.isAlreadyRunning);
    const alreadyPaidCount = isRunning ? Math.min(terms, parseInt(data.alreadyPaidCount, 10) || 0) : 0;
    const alreadyPaidAmount = isRunning
      ? (parseFloat(data.alreadyPaidAmount) || (alreadyPaidCount * installmentValue))
      : 0;

    let baseDate = new Date(data.firstDueDate || new Date());
    for (let i = 1; i <= terms; i++) {
      const dueDate = new Date(baseDate);
      if (freq === 'Diario') {
        dueDate.setDate(baseDate.getDate() + (i - 1));
      } else if (freq === 'Semanal') {
        dueDate.setDate(baseDate.getDate() + (i - 1) * 7);
      } else if (freq === 'Quincenal') {
        dueDate.setDate(baseDate.getDate() + (i - 1) * 15);
      } else {
        dueDate.setMonth(baseDate.getMonth() + (i - 1));
      }

      const isPaid = i <= alreadyPaidCount;
      installments.push({
        number: i,
        dueDate: dueDate.toISOString().split('T')[0],
        status: isPaid ? 'pagado' : (i === alreadyPaidCount + 1 ? 'proxima' : 'pendiente'),
        amount: installmentValue,
        capital: capitalPerInstallment,
        interest: interestPerInstallment,
        paidDate: isPaid ? (data.originalStartDate || dueDate.toISOString().split('T')[0]) : null,
        paymentMethod: isPaid ? 'Pago previo al registro' : null,
        reference: isPaid ? 'Cobro inicial acumulado' : null,
        receiptCode: isPaid ? ('INI-' + i) : null,
        receiptImage: null
      });
    }

    const remainingBal = Math.max(0, totalPayable - alreadyPaidAmount);
    const loanStatus = (alreadyPaidCount >= terms || remainingBal <= 0) ? 'liquidado' : 'vigente';

    const newLoan = {
      id: loanId,
      contractNumber: contractNumber,
      borrowerId: borrower.id,
      borrowerName: borrower.name,
      borrowerInitials: borrower.initials,
      borrowerDocument: borrower.document,
      loanType: 'Préstamo Personal RD$',
      principalAmount: principal,
      totalInterestRate: ratePercent,
      termCount: terms,
      frequency: freq,
      installmentValue: installmentValue,
      totalPayable: totalPayable,
      totalInterest: totalInterest,
      disbursementDate: data.originalStartDate || new Date().toISOString().split('T')[0],
      firstDueDate: data.firstDueDate || new Date().toISOString().split('T')[0],
      status: loanStatus,
      isAlreadyRunning: isRunning,
      alreadyPaidCount: alreadyPaidCount,
      alreadyPaidAmount: alreadyPaidAmount,
      remainingBalance: remainingBal,
      notes: data.notes || '',
      installments: installments
    };

    if (isRunning && alreadyPaidCount > 0) {
      if (!this.state.paymentsHistory) this.state.paymentsHistory = [];
      this.state.paymentsHistory.unshift({
        id: 'REC-INICIAL-' + loanId,
        loanId: loanId,
        contractNumber: contractNumber,
        borrowerId: borrower.id,
        borrowerName: borrower.name,
        installmentNumber: alreadyPaidCount,
        totalInstallments: terms,
        amount: alreadyPaidAmount,
        capital: capitalPerInstallment * alreadyPaidCount,
        interest: interestPerInstallment * alreadyPaidCount,
        method: 'Pago previo acumulado',
        date: data.originalStartDate || new Date().toISOString().split('T')[0],
        time: '12:00',
        reference: 'Saldo previo registrado',
        remainingBalance: remainingBal,
        notes: 'Cuotas previas pagadas antes del registro web'
      });
    }

    if (!this.state.loans) this.state.loans = [];
    this.state.loans.unshift(newLoan);
    this.saveState();
    return newLoan;
  }

  updateLoan(loanId, updatedData) {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Préstamo no encontrado');

    if (updatedData.principalAmount !== undefined) {
      loan.principalAmount = Number(updatedData.principalAmount);
    }
    if (updatedData.totalInterestRate !== undefined) {
      loan.totalInterestRate = Number(updatedData.totalInterestRate);
    }
    if (updatedData.frequency !== undefined) {
      loan.frequency = updatedData.frequency;
    }
    if (updatedData.notes !== undefined) {
      loan.notes = updatedData.notes;
    }
    if (updatedData.status !== undefined) {
      loan.status = updatedData.status;
    }

    const principal = Number(loan.principalAmount);
    const ratePercent = Number(loan.totalInterestRate);
    loan.totalInterest = Math.round(principal * (ratePercent / 100) * 100) / 100;
    loan.totalPayable = principal + loan.totalInterest;

    if (updatedData.termCount && parseInt(updatedData.termCount, 10) !== loan.termCount) {
      const newTerms = parseInt(updatedData.termCount, 10);
      loan.termCount = newTerms;
      loan.installmentValue = Math.round((loan.totalPayable / newTerms) * 100) / 100;
      const capitalPerInst = Math.round((principal / newTerms) * 100) / 100;
      const interestPerInst = Math.round((loan.totalInterest / newTerms) * 100) / 100;

      const existingPaid = loan.installments.filter(i => i.status === 'pagado');
      const newInstallments = [...existingPaid];
      let baseDate = new Date();
      if (loan.installments.length > 0) {
        baseDate = new Date(loan.installments[0].dueDate);
      }

      for (let i = existingPaid.length + 1; i <= newTerms; i++) {
        const dueDate = new Date(baseDate);
        if (loan.frequency === 'Diario') {
          dueDate.setDate(baseDate.getDate() + (i - 1));
        } else if (loan.frequency === 'Semanal') {
          dueDate.setDate(baseDate.getDate() + (i - 1) * 7);
        } else if (loan.frequency === 'Quincenal') {
          dueDate.setDate(baseDate.getDate() + (i - 1) * 15);
        } else {
          dueDate.setMonth(baseDate.getMonth() + (i - 1));
        }

        newInstallments.push({
          number: i,
          dueDate: dueDate.toISOString().split('T')[0],
          status: i === existingPaid.length + 1 ? 'proxima' : 'pendiente',
          amount: loan.installmentValue,
          capital: capitalPerInst,
          interest: interestPerInst,
          paidDate: null,
          paymentMethod: null,
          reference: null,
          receiptCode: null,
          receiptImage: null
        });
      }
      loan.installments = newInstallments;
    } else {
      loan.installmentValue = Math.round((loan.totalPayable / loan.termCount) * 100) / 100;
      const capPerInst = Math.round((principal / loan.termCount) * 100) / 100;
      const intPerInst = Math.round((loan.totalInterest / loan.termCount) * 100) / 100;

      loan.installments.forEach(inst => {
        if (inst.status !== 'pagado') {
          inst.amount = loan.installmentValue;
          inst.capital = capPerInst;
          inst.interest = intPerInst;
        }
      });
    }

    let remaining = 0;
    let allPaid = true;
    loan.installments.forEach(inst => {
      if (inst.status !== 'pagado') {
        remaining += inst.amount;
        allPaid = false;
      }
    });
    loan.remainingBalance = remaining;
    if (allPaid && loan.installments.length > 0) {
      loan.status = 'liquidado';
    }

    this.saveState();
    return loan;
  }

  deleteLoan(loanId) {
    this.state.loans = (this.state.loans || []).filter(l => l.id !== loanId);
    this.state.paymentsHistory = (this.state.paymentsHistory || []).filter(p => p.loanId !== loanId);
    this.saveState();
    return true;
  }

  registerPayment(paymentData) {
    const { loanId, installmentNumber, amount, method, date, time, reference, notes, receiptImage } = paymentData;
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Préstamo no encontrado: ' + loanId);

    const installment = (loan.installments || []).find(i => i.number === parseInt(installmentNumber, 10));
    if (!installment) throw new Error('Cuota no encontrada: ' + installmentNumber);

    const txCode = 'REC-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
    const numAmount = Number(amount);
    const prevPaid = Number(installment.paidAmount) || 0;
    const totalPaidOnInst = prevPaid + numAmount;
    const instTotal = Number(installment.amount) || 0;

    installment.paidAmount = totalPaidOnInst;
    installment.paidDate = date || new Date().toISOString().split('T')[0];
    installment.paymentMethod = method || 'Efectivo en Mano';
    installment.reference = reference || 'Cobro registrado';
    installment.receiptCode = txCode;
    installment.receiptImage = receiptImage || installment.receiptImage || null;

    if (totalPaidOnInst + 0.01 >= instTotal) {
      installment.status = 'pagado';
    } else {
      installment.status = 'parcial';
    }

    let pendingBalance = 0;
    let allPaid = true;
    loan.installments.forEach(inst => {
      if (inst.status !== 'pagado') {
        const rem = Math.max(0, (Number(inst.amount) || 0) - (Number(inst.paidAmount) || 0));
        pendingBalance += rem;
        allPaid = false;
      }
    });

    loan.remainingBalance = Math.round(pendingBalance * 100) / 100;
    if (allPaid) {
      loan.status = 'liquidado';
    } else {
      const nextPending = loan.installments.find(i => i.status !== 'pagado');
      if (nextPending && nextPending.status !== 'parcial') {
        nextPending.status = 'proxima';
      }
    }

    const borrower = this.getBorrowerById(loan.borrowerId);

    const paymentRecord = {
      id: txCode,
      loanId: loan.id,
      contractNumber: loan.contractNumber,
      borrowerId: loan.borrowerId,
      borrowerName: loan.borrowerName,
      borrowerDocument: borrower ? borrower.document : loan.borrowerDocument,
      borrowerPhone: borrower ? borrower.phone : '',
      installmentNumber: installment.number,
      totalInstallments: loan.termCount,
      amount: numAmount,
      capital: installment.capital,
      interest: installment.interest,
      method: method,
      date: date || new Date().toISOString().split('T')[0],
      time: time || new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
      reference: reference || 'Cobro directo',
      remainingBalance: pendingBalance,
      notes: notes || '',
      receiptImage: receiptImage || null
    };

    if (!this.state.paymentsHistory) {
      this.state.paymentsHistory = [];
    }
    this.state.paymentsHistory.unshift(paymentRecord);
    this.saveState();

    return {
      paymentRecord,
      updatedLoan: loan,
      remainingBalance: pendingBalance
    };
  }

  exportBackupJSON() {
    const backup = {
      app: 'Julio Préstamos Web',
      version: '1.0-web-auth',
      exportedAt: new Date().toISOString(),
      data: this.state
    };
    return JSON.stringify(backup, null, 2);
  }

  importBackupJSON(jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed && parsed.data && Array.isArray(parsed.data.borrowers)) {
        this.state = parsed.data;
        this.saveState();
        return true;
      }
      if (parsed && Array.isArray(parsed.borrowers)) {
        this.state = parsed;
        this.saveState();
        return true;
      }
      return false;
    } catch (e) {
      console.error('Error al importar copia de seguridad:', e);
      return false;
    }
  }
}

window.loanStore = new LoanLedgerStore();
