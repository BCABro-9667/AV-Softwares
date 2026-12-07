import { calculateQuotationTotals, deriveTaxMode } from '../src/lib/calc';
import type { SettingsData } from '../src/schemas/index';
import { getDb, nextQuotationNumber } from './db';

export const DEFAULT_TERMS: string[] = [
  'This quotation is valid for the period mentioned above.',
  'Work will commence after written approval.',
  'Payment shall be made according to the agreed payment schedule.',
  'Any additional work outside the quotation will be charged separately.',
  'Project timelines depend on timely receipt of required information and approvals.',
  'Any applicable taxes will be charged as mentioned in the quotation.',
  'Delays in payment may affect project delivery.',
  'Source code, intellectual property and ownership will be transferred according to the agreed payment and delivery terms.',
  'Changes beyond the agreed scope may require a revised quotation.',
  'This quotation is subject to mutual agreement between the client and service provider.',
];

export const DEFAULT_SETTINGS: SettingsData = {
  profile: {
    brandName: 'AV Softwares',
    name: 'Avdhesh Kumar',
    designation: 'Software Engineer',
    mobile: '+91 96673 46203',
    email: 'avdhesh.softwares@gmail.com',
    address: 'IMT, Manesar, Gurgaon – 122505',
    state: 'Haryana',
    website: 'https://www.avdheshkumar.me',
  },
  logoUrl: '',
  signatureUrl: '',
  paymentQrUrl: '',
  gst: {
    enabled: true,
    gstin: '06AABCU9603R1ZM',
    stateCode: '06',
    defaultRate: 18,
  },
  bank: {
    bankName: 'HDFC Bank',
    accountName: 'Avdhesh Kumar',
    accountNumber: '50100489210344',
    ifsc: 'HDFC0001842',
    upi: 'avdhesh.softwares@okhdfcbank',
  },
  numbering: {
    prefix: 'AVQ',
    padding: 3,
  },
  defaultCurrency: 'INR',
  defaultValidityDays: 15,
  defaultPdfTemplate: 'modern',
  defaultTerms: DEFAULT_TERMS,
  enableRoundOff: false,
  emailDefaults: {
    subject: 'Quotation {{quotationNumber}} from AV Softwares',
    body: `Dear {{clientName}},\n\nPlease find attached quotation {{quotationNumber}} for {{amount}}, valid until {{validUntil}}.\n\nYou can also view and respond to the quotation online here:\n{{link}}\n\nPlease let us know if you have any questions or would like to proceed.\n\nBest regards,\nAvdhesh Kumar\nSoftware Engineer | AV Softwares`,
  },
  theme: 'light',
};

export function getSettings(): SettingsData {
  const db = getDb();
  const row = db.prepare('SELECT data_json FROM settings WHERE id = ?').get('singleton') as
    | { data_json: string }
    | undefined;
  if (!row) {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO settings (id, data_json, updated_at) VALUES (?, ?, ?)').run(
      'singleton',
      JSON.stringify(DEFAULT_SETTINGS),
      now,
    );
    return DEFAULT_SETTINGS;
  }
  return { ...DEFAULT_SETTINGS, ...JSON.parse(row.data_json) };
}

export function seedIfEmpty() {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const existingSettings = db.prepare('SELECT id, data_json FROM settings WHERE id = ?').get('singleton') as
      | { id: string; data_json: string }
      | undefined;
    const existingClients = db.prepare('SELECT COUNT(*) as c FROM clients').get() as { c: number };
    const existingCatalogue = db.prepare('SELECT COUNT(*) as c FROM catalogue_items').get() as {
      c: number;
    };

    if (!existingSettings) {
      db.prepare('INSERT OR IGNORE INTO settings (id, data_json, updated_at) VALUES (?, ?, ?)').run(
        'singleton',
        JSON.stringify(DEFAULT_SETTINGS),
        new Date().toISOString(),
      );
    } else {
      try {
        const parsed = JSON.parse(existingSettings.data_json) as SettingsData;
        let changed = false;
        if (parsed.profile?.brandName === 'AV QUOTATIONS') {
          parsed.profile.brandName = 'AV Softwares';
          changed = true;
        }
        if (parsed.emailDefaults?.subject?.includes('AV QUOTATIONS')) {
          parsed.emailDefaults.subject = parsed.emailDefaults.subject.replace(/AV QUOTATIONS/g, 'AV Softwares');
          changed = true;
        }
        if (parsed.emailDefaults?.body?.includes('AV QUOTATIONS')) {
          parsed.emailDefaults.body = parsed.emailDefaults.body.replace(/AV QUOTATIONS/g, 'AV Softwares');
          changed = true;
        }
        if (changed) {
          db.prepare('UPDATE settings SET data_json = ?, updated_at = ? WHERE id = ?').run(
            JSON.stringify(parsed),
            new Date().toISOString(),
            'singleton',
          );
        }
      } catch {
        // ignore malformed existing settings
      }
    }

    if (existingClients.c > 0 || existingCatalogue.c > 0) {
      db.exec('COMMIT');
      return;
    }

  const now = new Date();
  const iso = (daysOffset: number) => {
    const d = new Date(now.getTime() + daysOffset * 86400_000);
    return d.toISOString().slice(0, 10);
  };
  const isoTs = (daysOffset: number) => {
    const d = new Date(now.getTime() + daysOffset * 86400_000);
    return d.toISOString();
  };

  // Seed Catalogue Items
  const catalogue = [
    {
      id: 'cat-1',
      type: 'service',
      name: 'Full-Stack Web Application Architecture',
      description: 'End-to-end TypeScript web application with REST APIs, database schema, and responsive dashboard.',
      unit: 'lot',
      rate: 125000,
      taxPercent: 18,
      hsnSac: '998314',
    },
    {
      id: 'cat-2',
      type: 'service',
      name: 'Mobile App Development (iOS & Android)',
      description: 'Cross-platform mobile build with offline persistence, push notifications, and store deployment.',
      unit: 'lot',
      rate: 165000,
      taxPercent: 18,
      hsnSac: '998314',
    },
    {
      id: 'cat-3',
      type: 'service',
      name: 'UI/UX Design System & Interactive Prototype',
      description: 'Component library, responsive grids, design tokens, and clickable Figma handoff.',
      unit: 'lot',
      rate: 45000,
      taxPercent: 18,
      hsnSac: '998313',
    },
    {
      id: 'cat-4',
      type: 'service',
      name: 'Payment Gateway & GST Billing Integration',
      description: 'Razorpay / Stripe webhook reconciliation, automated GST invoice math, and ledger sync.',
      unit: 'lot',
      rate: 32000,
      taxPercent: 18,
      hsnSac: '998314',
    },
    {
      id: 'cat-5',
      type: 'service',
      name: 'Cloud DevOps, CI/CD & Monitoring Setup',
      description: 'Dockerized deployment pipeline, SSL provisioning, automated daily backups, and uptime alerts.',
      unit: 'lot',
      rate: 28000,
      taxPercent: 18,
      hsnSac: '998315',
    },
    {
      id: 'cat-6',
      type: 'service',
      name: 'Monthly Engineering Retainer & SLA Support',
      description: 'Dedicated engineering hours for feature enhancements, security patches, and priority support.',
      unit: 'months',
      rate: 35000,
      taxPercent: 18,
      hsnSac: '998313',
    },
  ];

  const insertCat = db.prepare(
    `INSERT INTO catalogue_items (id, type, name, description, unit, rate, tax_percent, hsn_sac, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const item of catalogue) {
    insertCat.run(
      item.id,
      item.type,
      item.name,
      item.description,
      item.unit,
      item.rate,
      item.taxPercent,
      item.hsnSac,
      isoTs(-90),
      isoTs(-90),
    );
  }

  // Seed Terms Templates
  db.prepare(
    `INSERT INTO terms_templates (id, name, terms_json, is_default, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('terms-default', 'Standard Software & Consulting Terms', JSON.stringify(DEFAULT_TERMS), 1, isoTs(-90), isoTs(-90));

  db.prepare(
    `INSERT INTO terms_templates (id, name, terms_json, is_default, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    'terms-retainer',
    'Monthly Retainer & SLA Terms',
    JSON.stringify([
      'Retainer fee is billed in advance at the start of each billing cycle.',
      'Unused engineering hours do not roll over beyond 30 calendar days.',
      'Critical production incidents are acknowledged within 4 business hours.',
      'Third-party cloud, SMS, and API infrastructure charges are billed at actuals.',
    ]),
    0,
    isoTs(-60),
    isoTs(-60),
  );

  // Seed Quotation Templates
  db.prepare(
    `INSERT INTO quotation_templates (id, name, project_description, items_json, terms_json, payment_terms, delivery_timeline, pdf_template, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    'qtpl-1',
    'SaaS MVP Launch Package',
    'Complete architecture, design system, core web platform, and cloud deployment for a SaaS MVP.',
    JSON.stringify([
      {
        id: 't1',
        name: 'UI/UX Design System & Interactive Prototype',
        description: 'Responsive design tokens, component specs, and core user flows.',
        quantity: 1,
        unit: 'lot',
        rate: 45000,
        discountType: 'percent',
        discount: 0,
        taxPercent: 18,
        order: 0,
      },
      {
        id: 't2',
        name: 'Full-Stack Web Application Architecture',
        description: 'Backend API, role-based auth, relational database, and admin portal.',
        quantity: 1,
        unit: 'lot',
        rate: 125000,
        discountType: 'percent',
        discount: 5,
        taxPercent: 18,
        order: 1,
      },
      {
        id: 't3',
        name: 'Cloud DevOps, CI/CD & Monitoring Setup',
        description: 'Automated build pipeline, HTTPS, and daily database snapshots.',
        quantity: 1,
        unit: 'lot',
        rate: 28000,
        discountType: 'percent',
        discount: 0,
        taxPercent: 18,
        order: 2,
      },
    ]),
    JSON.stringify(DEFAULT_TERMS),
    '40% advance on kickoff, 40% on staging sign-off, 20% on production handover',
    '6–8 weeks from kickoff',
    'modern',
    isoTs(-60),
    isoTs(-60),
  );

  // Seed Clients
  const clients = [
    {
      id: 'cli-1',
      name: 'Aravalli Precision Engineering Pvt. Ltd.',
      contactPerson: 'Rohan Malhotra',
      email: 'rohan.malhotra@aravalliengineering.in',
      mobile: '+91 98112 44019',
      address: 'Plot 42, Sector 7, IMT Manesar, Gurugram – 122051',
      gstin: '06AABCA4821K1Z4',
      state: 'Haryana',
      notes: 'Preferred manufacturing partner in IMT Manesar. Billing cycle 15 days.',
    },
    {
      id: 'cli-2',
      name: 'Kaveri FinTech Solutions LLP',
      contactPerson: 'Ananya Deshmukh',
      email: 'ananya@kaverifintech.co.in',
      mobile: '+91 98204 71832',
      address: 'Level 8, One BKC, Bandra East, Mumbai – 400051',
      gstin: '27AAKFK8312M1Z9',
      state: 'Maharashtra',
      notes: 'Inter-state IGST billing. Requires itemized SAC codes.',
    },
    {
      id: 'cli-3',
      name: 'Indraprastha Health Diagnostics',
      contactPerson: 'Dr. Vikram Sethi',
      email: 'vikram.sethi@ipdiagnostics.in',
      mobile: '+91 98103 55210',
      address: 'B-14, Okhla Industrial Area Phase II, New Delhi – 110020',
      gstin: '07AABCI9120D1Z2',
      state: 'Delhi',
      notes: 'Patient portal & lab report automation client.',
    },
    {
      id: 'cli-4',
      name: 'Deccan Cloud Logistics Pvt. Ltd.',
      contactPerson: 'Karthik Rao',
      email: 'karthik@deccanlogistics.io',
      mobile: '+91 99001 64328',
      address: '100 Feet Road, Indiranagar, Bengaluru – 560038',
      gstin: '29AABCD7741P1Z7',
      state: 'Karnataka',
      notes: 'Fleet tracking & ERP integration account.',
    },
  ];

  const insertClient = db.prepare(
    `INSERT INTO clients (id, name, contact_person, email, mobile, address, gstin, state, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const c of clients) {
    insertClient.run(
      c.id,
      c.name,
      c.contactPerson,
      c.email,
      c.mobile,
      c.address,
      c.gstin,
      c.state,
      c.notes,
      isoTs(-80),
      isoTs(-80),
    );
  }

  // Seed Quotations across months
  const seedQuotes = [
    {
      id: 'quo-1',
      client: clients[0],
      daysAgo: 72,
      validDays: 15,
      status: 'accepted',
      projectName: 'Factory Inventory & Dispatch ERP Portal',
      projectDescription: 'Custom web portal for raw material tracking, barcode dispatch, and GST challan export.',
      paymentTerms: '50% advance, 50% on UAT sign-off',
      deliveryTimeline: '6 weeks',
      template: 'modern',
      items: [
        {
          id: 'i1',
          name: 'Full-Stack Web Application Architecture',
          description: 'Inventory modules, dispatch workflows, and role-based operator dashboards.',
          quantity: 1,
          unit: 'lot',
          rate: 125000,
          discountType: 'percent' as const,
          discount: 5,
          taxPercent: 18,
          order: 0,
        },
        {
          id: 'i2',
          name: 'Cloud DevOps, CI/CD & Monitoring Setup',
          description: 'Automated daily encrypted backups and server monitoring.',
          quantity: 1,
          unit: 'lot',
          rate: 28000,
          discountType: 'amount' as const,
          discount: 0,
          taxPercent: 18,
          order: 1,
        },
      ],
      additionalDiscount: { type: 'amount' as const, value: 0 },
      shipping: 0,
    },
    {
      id: 'quo-2',
      client: clients[1],
      daysAgo: 45,
      validDays: 30,
      status: 'accepted',
      projectName: 'Merchant Settlement & Razorpay Reconciliation Engine',
      projectDescription: 'Automated ledger reconciliation, webhook verifier, and finance audit exports.',
      paymentTerms: '40% advance, 30% milestone 1, 30% handover',
      deliveryTimeline: '5 weeks',
      template: 'modern',
      items: [
        {
          id: 'i1',
          name: 'Payment Gateway & GST Billing Integration',
          description: 'Automated payout matching and split-settlement webhooks.',
          quantity: 2,
          unit: 'lot',
          rate: 32000,
          discountType: 'percent' as const,
          discount: 0,
          taxPercent: 18,
          order: 0,
        },
        {
          id: 'i2',
          name: 'Monthly Engineering Retainer & SLA Support',
          description: 'Priority L2 engineering support and compliance updates.',
          quantity: 3,
          unit: 'months',
          rate: 35000,
          discountType: 'percent' as const,
          discount: 10,
          taxPercent: 18,
          order: 1,
        },
      ],
      additionalDiscount: { type: 'amount' as const, value: 2500 },
      shipping: 0,
    },
    {
      id: 'quo-3',
      client: clients[2],
      daysAgo: 28,
      validDays: 10,
      status: 'expired',
      projectName: 'Diagnostic Patient Report Portal',
      projectDescription: 'Secure PDF lab report delivery with OTP login and doctor referral analytics.',
      paymentTerms: '50% upfront, 50% on launch',
      deliveryTimeline: '4 weeks',
      template: 'modern',
      items: [
        {
          id: 'i1',
          name: 'UI/UX Design System & Interactive Prototype',
          description: 'Accessible healthcare typography and patient mobile layouts.',
          quantity: 1,
          unit: 'lot',
          rate: 45000,
          discountType: 'percent' as const,
          discount: 0,
          taxPercent: 18,
          order: 0,
        },
        {
          id: 'i2',
          name: 'Full-Stack Web Application Architecture',
          description: 'Patient portal + lab technician upload console.',
          quantity: 1,
          unit: 'lot',
          rate: 95000,
          discountType: 'percent' as const,
          discount: 0,
          taxPercent: 18,
          order: 1,
        },
      ],
      additionalDiscount: { type: 'amount' as const, value: 0 },
      shipping: 0,
    },
    {
      id: 'quo-4',
      client: clients[3],
      daysAgo: 12,
      validDays: 20,
      status: 'viewed',
      projectName: 'Fleet Telemetry & Driver Mobile Companion',
      projectDescription: 'Android driver check-in app paired with live dispatch command center.',
      paymentTerms: '30% advance, 40% beta release, 30% final delivery',
      deliveryTimeline: '8 weeks',
      template: 'modern',
      items: [
        {
          id: 'i1',
          name: 'Mobile App Development (iOS & Android)',
          description: 'Offline-first trip logging, POD photo capture, and route checklist.',
          quantity: 1,
          unit: 'lot',
          rate: 165000,
          discountType: 'percent' as const,
          discount: 5,
          taxPercent: 18,
          order: 0,
        },
        {
          id: 'i2',
          name: 'Cloud DevOps, CI/CD & Monitoring Setup',
          description: 'Zero-downtime blue/green deployment setup.',
          quantity: 1,
          unit: 'lot',
          rate: 28000,
          discountType: 'amount' as const,
          discount: 0,
          taxPercent: 18,
          order: 1,
        },
      ],
      additionalDiscount: { type: 'amount' as const, value: 0 },
      shipping: 0,
    },
    {
      id: 'quo-5',
      client: clients[0],
      daysAgo: 5,
      validDays: 25,
      status: 'sent',
      projectName: 'Vendor Onboarding & RFQ Automation Module',
      projectDescription: 'Supplier KYC portal, automated quote comparison, and PO PDF generator.',
      paymentTerms: '50% advance, 50% upon deployment',
      deliveryTimeline: '4 weeks',
      template: 'modern',
      items: [
        {
          id: 'i1',
          name: 'Full-Stack Web Application Architecture',
          description: 'Vendor portal & procurement approval workflow.',
          quantity: 1,
          unit: 'lot',
          rate: 88000,
          discountType: 'percent' as const,
          discount: 0,
          taxPercent: 18,
          order: 0,
        },
      ],
      additionalDiscount: { type: 'amount' as const, value: 0 },
      shipping: 0,
    },
    {
      id: 'quo-6',
      client: clients[1],
      daysAgo: 1,
      validDays: 15,
      status: 'draft',
      projectName: 'Q1 Compliance Audit & Performance Optimization',
      projectDescription: 'Database query indexing, API latency reduction, and OWASP security hardening.',
      paymentTerms: '100% upon completion report',
      deliveryTimeline: '2 weeks',
      template: 'modern',
      items: [
        {
          id: 'i1',
          name: 'Monthly Engineering Retainer & SLA Support',
          description: 'Focused 2-week optimization sprint.',
          quantity: 1,
          unit: 'lot',
          rate: 42000,
          discountType: 'percent' as const,
          discount: 0,
          taxPercent: 18,
          order: 0,
        },
      ],
      additionalDiscount: { type: 'amount' as const, value: 0 },
      shipping: 0,
    },
  ];

  const insertQuotation = db.prepare(
    `INSERT INTO quotations (
      id, number, year, seq, status, status_history_json, date, valid_until,
      client_id, client_snapshot_json, project_name, project_description,
      payment_terms, delivery_timeline, currency, items_json,
      additional_discount_json, shipping, totals_json, tax_mode, tax_mode_override,
      enable_round_off, terms_json, notes, template, include_payment_info,
      payment_info_json, pdf_version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );

  for (const sq of seedQuotes) {
    const qDate = iso(-sq.daysAgo);
    const validUntil = iso(-sq.daysAgo + sq.validDays);
    const year = Number(qDate.slice(0, 4));
    const num = nextQuotationNumber(DEFAULT_SETTINGS.numbering.prefix, DEFAULT_SETTINGS.numbering.padding, year);
    const taxMode = deriveTaxMode(DEFAULT_SETTINGS.profile.state, sq.client.state, true);
    const calc = calculateQuotationTotals({
      items: sq.items,
      additionalDiscount: sq.additionalDiscount,
      shipping: sq.shipping,
      taxMode,
      enableRoundOff: false,
      currency: 'INR',
    });

    const history = [
      { status: 'draft', at: isoTs(-sq.daysAgo), note: 'Quotation created' },
      ...(sq.status !== 'draft'
        ? [{ status: 'sent', at: isoTs(-sq.daysAgo + 1), note: 'Dispatched to client' }]
        : []),
      ...(sq.status === 'viewed' || sq.status === 'accepted'
        ? [{ status: 'viewed', at: isoTs(-sq.daysAgo + 2), note: 'Client opened quotation link' }]
        : []),
      ...(sq.status === 'accepted'
        ? [{ status: 'accepted', at: isoTs(-sq.daysAgo + 4), note: 'Approved via email confirmation' }]
        : []),
      ...(sq.status === 'expired'
        ? [{ status: 'expired', at: isoTs(-sq.daysAgo + sq.validDays + 1), note: 'Validity period elapsed' }]
        : []),
    ];

    insertQuotation.run(
      sq.id,
      num.number,
      num.year,
      num.seq,
      sq.status,
      JSON.stringify(history),
      qDate,
      validUntil,
      sq.client.id,
      JSON.stringify(sq.client),
      sq.projectName,
      sq.projectDescription,
      sq.paymentTerms,
      sq.deliveryTimeline,
      'INR',
      JSON.stringify(calc.items),
      JSON.stringify(sq.additionalDiscount),
      sq.shipping,
      JSON.stringify(calc.totals),
      taxMode,
      'auto',
      0,
      JSON.stringify(DEFAULT_TERMS),
      '',
      sq.template,
      1,
      JSON.stringify(DEFAULT_SETTINGS.bank),
      isoTs(-sq.daysAgo),
      isoTs(-sq.daysAgo + 1),
    );
  }

  // Seed Payments
  const insertPayment = db.prepare(
    `INSERT INTO payments (id, quotation_id, client_id, amount, date, method, reference, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insertPayment.run('pay-1', 'quo-1', 'cli-1', 86582.5, iso(-65), 'NEFT/RTGS', 'HDFCN202688101', '50% kickoff advance', isoTs(-65), isoTs(-65));
  insertPayment.run('pay-2', 'quo-1', 'cli-1', 86582.5, iso(-20), 'NEFT/RTGS', 'HDFCN202699214', 'Final UAT handover balance', isoTs(-20), isoTs(-20));
  insertPayment.run('pay-3', 'quo-2', 'cli-2', 75000, iso(-35), 'UPI', 'UPI-4109283712', 'Initial milestone tranche', isoTs(-35), isoTs(-35));

  // Seed Expenses
  const insertExpense = db.prepare(
    `INSERT INTO expenses (id, title, category, amount, date, quotation_id, vendor, attachment_url, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
  );
  insertExpense.run('exp-1', 'AWS Mumbai Production Cluster', 'Hosting & Cloud', 6450, iso(-50), 'quo-1', 'Amazon Web Services', 'Staging & DB RDS instance', isoTs(-50), isoTs(-50));
  insertExpense.run('exp-2', 'JetBrains & Figma Annual Seats', 'Software & SaaS', 14200, iso(-38), '', 'JetBrains / Figma', 'Developer tooling license', isoTs(-38), isoTs(-38));
  insertExpense.run('exp-3', 'UI Motion Assets & Iconography Subcontract', 'Subcontractor', 18000, iso(-25), 'quo-2', 'Studio Kinetix', 'Custom dashboard illustrations', isoTs(-25), isoTs(-25));
  insertExpense.run('exp-4', 'GST Quarterly Filing & CA Retainership', 'Tax & Compliance', 4500, iso(-10), '', 'Sharma & Associates', 'Q3 GSTR-1 & GSTR-3B filing', isoTs(-10), isoTs(-10));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
