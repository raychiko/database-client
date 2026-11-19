import * as XLSX from 'xlsx';
import { VisaClient, StayPermitReminderItem } from '../../types';

export function exportClientsToExcel(clients: VisaClient[], filename = 'Visa_Database_Bali_Ease.xlsx') {
  // Column structure matching Bali Ease standard
  const rows = clients.map((client, index) => ({
    'No': index + 1,
    'Date': client.date || '',
    'Rekanan': client.rekanan || '',
    'Imigrasi': client.imigrasi || '',
    'Service': client.service || '',
    'Nama Client': client.namaClient || '',
    'No. Telepon / Phone': String(client.clientPhone || ''),
    'No Permohonan': client.noPermohonan || '',
    'No Passport': String(client.noPassport || ''), // preserve text
    'Status': client.status || '',
    'Staypermit': client.staypermit || '',
    'EVISA': client.evisa || '',
    'Sponsor': client.sponsor || '',
    'Status Follow-up': client.statusFollowUp || '',
    'Remark': client.remark || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Ensure 'No Passport' and 'No. Telepon / Phone' columns are formatted as text so leading zeroes are preserved
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');

  let passportColIdx = -1;
  let phoneColIdx = -1;
  for (let C = range.s.c; C <= range.e.c; ++C) {
    const headerCell = worksheet[XLSX.utils.encode_cell({ r: range.s.r, c: C })];
    if (headerCell) {
      const headerVal = String(headerCell.v || '').toLowerCase();
      if (headerVal.includes('passport')) passportColIdx = C;
      if (headerVal.includes('telepon') || headerVal.includes('phone')) phoneColIdx = C;
    }
  }

  for (let R = range.s.r + 1; R <= range.e.r; ++R) {
    if (passportColIdx >= 0) {
      const pCell = worksheet[XLSX.utils.encode_cell({ r: R, c: passportColIdx })];
      if (pCell) {
        pCell.t = 's';
        pCell.v = String(pCell.v || '');
      }
    }
    if (phoneColIdx >= 0) {
      const phCell = worksheet[XLSX.utils.encode_cell({ r: R, c: phoneColIdx })];
      if (phCell) {
        phCell.t = 's';
        phCell.v = String(phCell.v || '');
      }
    }
  }

  worksheet['!cols'] = [
    { wch: 6 },  // No
    { wch: 12 }, // Date
    { wch: 20 }, // Rekanan
    { wch: 24 }, // Imigrasi
    { wch: 18 }, // Service
    { wch: 25 }, // Nama Client
    { wch: 20 }, // No. Telepon / Phone
    { wch: 18 }, // No Permohonan
    { wch: 16 }, // No Passport
    { wch: 14 }, // Status
    { wch: 14 }, // Staypermit
    { wch: 18 }, // EVISA
    { wch: 22 }, // Sponsor
    { wch: 18 }, // Status Follow-up
    { wch: 30 }, // Remark
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Visa Database');

  XLSX.writeFile(workbook, filename);
}

export function exportRemindersToExcel(
  items: StayPermitReminderItem[],
  filename = 'Stay_Permit_Reminder_Selected.xlsx'
) {
  const rows = items.map((item, index) => ({
    'No': index + 1,
    'Nama Client': item.client.namaClient || '',
    'No Passport': String(item.client.noPassport || ''),
    'No. Telepon': String(item.client.clientPhone || ''),
    'Visa Type / Service': item.client.service || '',
    'Stay Permit Expiry': item.client.staypermit || '',
    'Remaining Days': item.remainingDays,
    'Reminder Stage': item.stage,
    'Priority': item.priority,
    'Threshold (Days)': item.thresholdDays,
    'Sponsor': item.client.sponsor || '',
    'Rekanan': item.client.rekanan || '',
    'Status Visa': item.client.status || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
  for (let R = range.s.r + 1; R <= range.e.r; ++R) {
    const passCell = worksheet[XLSX.utils.encode_cell({ r: R, c: 2 })];
    if (passCell) {
      passCell.t = 's';
      passCell.v = String(passCell.v || '');
    }
    const phoneCell = worksheet[XLSX.utils.encode_cell({ r: R, c: 3 })];
    if (phoneCell) {
      phoneCell.t = 's';
      phoneCell.v = String(phoneCell.v || '');
    }
  }
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 22 },
    { wch: 16 },
    { wch: 15 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 22 },
    { wch: 18 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Stay Permit Reminder');
  XLSX.writeFile(workbook, filename);
}

export interface FollowUpExportRow {
  client: VisaClient;
  cycleState: string;
  followUpStatus: string;
  firstFollowUpDate: string;
  assignedCsName: string;
  lastContactedAt: string;
  nextFollowUpDate: string;
  clientResponse: string;
  remark: string;
}

export function exportFollowUpsToExcel(
  rowsData: FollowUpExportRow[],
  filename = 'Follow_Up_Management_Selected.xlsx'
) {
  const rows = rowsData.map((row, index) => ({
    'No': index + 1,
    'Nama Client': row.client.namaClient || '',
    'No Passport': String(row.client.noPassport || ''),
    'No. Telepon': String(row.client.clientPhone || ''),
    'Jenis Visa': row.client.service || '',
    'Expired Stay Permit': row.client.staypermit || '',
    'Siklus': row.cycleState,
    'Tgl Follow Up Pertama': row.firstFollowUpDate || '',
    'CS Bertanggung Jawab': row.assignedCsName || '',
    'Status Follow Up': row.followUpStatus || '',
    'Terakhir Dihubungi': row.lastContactedAt || '',
    'Jadwal Follow Up Berikutnya': row.nextFollowUpDate || '',
    'Respons Client': row.clientResponse || '',
    'Remarks / Notes': row.remark || '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
  for (let R = range.s.r + 1; R <= range.e.r; ++R) {
    const passCell = worksheet[XLSX.utils.encode_cell({ r: R, c: 2 })];
    if (passCell) {
      passCell.t = 's';
      passCell.v = String(passCell.v || '');
    }
    const phoneCell = worksheet[XLSX.utils.encode_cell({ r: R, c: 3 })];
    if (phoneCell) {
      phoneCell.t = 's';
      phoneCell.v = String(phoneCell.v || '');
    }
  }
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 16 },
    { wch: 18 },
    { wch: 20 },
    { wch: 16 },
    { wch: 12 },
    { wch: 18 },
    { wch: 20 },
    { wch: 22 },
    { wch: 16 },
    { wch: 22 },
    { wch: 25 },
    { wch: 32 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Follow Up Management');
  XLSX.writeFile(workbook, filename);
}
