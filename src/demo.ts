import { db, uid, setMeta, getMeta, type Checklist, type Equipment, type Person, type Vehicle } from './db';
import { createCall, createIncident, createKey, createTask, addNote, moveKey, createCashIn, createExpense } from './data';
import type { T } from './i18n';
import { addDays, atTime, DAY, HOUR, MIN, now, startOfDay } from './utils';

/** Base setup (not demo): personal equipment and the 6 daily checklists. */
export async function seedBase(t: T) {
  if (await getMeta('seeded', false)) return;
  const eqKeys = ['phone', 'powerbank', 'cable', 'headset', 'watch', 'wallet', 'personalKeys', 'officeKeys', 'roomKeys', 'vehicleKeys', 'notebook', 'pens', 'documents', 'usb', 'flashlight'];
  const electronic = new Set(['phone', 'powerbank', 'headset', 'watch', 'flashlight']);
  const eq: Equipment[] = eqKeys.map((k, i) => ({ id: 'eq-' + k, name: t('eqi.' + k), electronic: electronic.has(k), order: i }));
  const L = (...keys: string[]) => keys.map((k) => ({ id: uid(), label: k.startsWith('eqi.') || k.startsWith('cli.') ? t(k) : k }));
  const lists: Checklist[] = [
    { id: 'cl-room', name: t('cl.room'), order: 0, items: L('eqi.phone', 'eqi.powerbank', 'eqi.cable', 'eqi.headset', 'eqi.watch', 'eqi.wallet', 'eqi.officeKeys', 'eqi.roomKeys', 'eqi.notebook', 'eqi.pens', 'cli.badge', 'cli.roomLocked') },
    { id: 'cl-office', name: t('cl.office'), order: 1, items: L('eqi.phone', 'eqi.wallet', 'eqi.documents', 'eqi.usb', 'eqi.vehicleKeys', 'cli.keyBox', 'cli.pcLocked', 'cli.officeLocked') },
    { id: 'cl-field', name: t('cl.field'), order: 2, items: L('cli.missionOrder', 'cli.ppe', 'cli.water', 'eqi.phone', 'eqi.powerbank', 'eqi.flashlight', 'eqi.notebook', 'cli.emergencyNumbers', 'cli.vehiclePapers', 'cli.fuelOk') },
    { id: 'cl-drive', name: t('cl.drive'), order: 3, items: L('cli.license', 'cli.vehiclePapers', 'cli.walkaround', 'cli.tyres', 'cli.fuelOk', 'cli.seatbelt', 'cli.phoneDriving', 'cli.route') },
    { id: 'cl-travel', name: t('cl.travel'), order: 4, items: L('cli.id', 'cli.missionOrder', 'eqi.wallet', 'eqi.phone', 'eqi.cable', 'eqi.powerbank', 'cli.clothes', 'cli.meds', 'cli.handover') },
    { id: 'cl-eod', name: t('cl.eod'), order: 5, items: L('cli.reviewTasks', 'cli.keysCheck', 'cli.callbacksCheck', 'cli.tomorrow', 'cli.chargeAll', 'eqi.officeKeys', 'cli.officeLocked') }
  ];
  // never overwrite items that already exist (e.g. just pulled from the cloud)
  const haveEq = new Set((await db.equipment.toArray()).map((e) => e.id));
  const haveCl = new Set((await db.checklists.toArray()).map((c) => c.id));
  await db.equipment.bulkPut(eq.filter((e) => !haveEq.has(e.id)));
  await db.checklists.bulkPut(lists.filter((c) => !haveCl.has(c.id)));
  await setMeta('seeded', true);
}

/** Realistic demonstration data (oilfield services base, Hassi Messaoud). Removable in Settings. */
export async function loadDemo(t: T, me: string) {
  const n = now();
  const today = startOfDay();
  const demo = true;
  const people: Person[] = [
    { id: uid(), demo, name: 'Farid Zerrouki', position: 'Chef de base', role: 'Direction', phone: '0550 00 00 01', availability: 'available' },
    { id: uid(), demo, name: 'Karim Benali', position: 'Chauffeur poids lourd', role: 'Chauffeur', phone: '0550 00 00 02', availability: 'mission' },
    { id: uid(), demo, name: 'Sofiane Kaci', position: 'Chauffeur', role: 'Chauffeur', phone: '0550 00 00 03', availability: 'available' },
    { id: uid(), demo, name: 'Nadir Haddad', position: 'Chauffeur', role: 'Chauffeur', phone: '0550 00 00 04', availability: 'absent', absenceUntil: addDays(n, 2) },
    { id: uid(), demo, name: 'Samir Ouali', position: 'Chef mécanicien', role: 'Atelier', phone: '0550 00 00 05', availability: 'busy', responsibilities: 'Entretien, vidanges, diagnostic' },
    { id: uid(), demo, name: 'Rachid Belkacem', position: 'Magasinier', role: 'Pièces de rechange', phone: '0550 00 00 06', availability: 'available' },
    { id: uid(), demo, name: 'Leila Mansouri', position: 'Responsable RH', role: 'Administration', phone: '0550 00 00 07', availability: 'available' },
    { id: uid(), demo, name: 'Yacine Hamidi', position: 'Superviseur HSE', role: 'HSE', phone: '0550 00 00 08', availability: 'mission' }
  ];
  await db.people.bulkPut(people);
  const V = (reg: string, type: string, p: Partial<Vehicle>): Vehicle => ({ id: uid(), demo, reg, type, status: 'available', ...p });
  const vehicles = [
    V('01452-119-30', 'Toyota Land Cruiser HZJ79', { driver: 'Sofiane Kaci', mileage: 184_250, fuelLevel: 70, insuranceExpiry: addDays(n, 9), inspectionExpiry: addDays(n, 120), oilChangeKm: 185_000, location: 'Base HMD' }),
    V('02311-120-30', 'Toyota Hilux 2.4 D-4D', { driver: 'Nadir Haddad', status: 'in_use', mileage: 96_400, fuelLevel: 15, insuranceExpiry: addDays(n, 200), inspectionExpiry: addDays(n, 60), oilChangeDue: addDays(n, 4), location: 'Puits MD-412' }),
    V('00877-117-30', 'Mercedes Actros 3341', { driver: 'Karim Benali', status: 'in_use', mileage: 412_900, fuelLevel: 55, insuranceExpiry: addDays(n, 90), inspectionExpiry: addDays(n, -3), oilChangeKm: 420_000, location: 'Route RN3 → Rhourde Nouss' }),
    V('03105-121-30', 'Renault Kerax 380 (citerne eau)', { status: 'breakdown', mileage: 288_300, insuranceExpiry: addDays(n, 150), inspectionExpiry: addDays(n, 30), problems: 'Fuite circuit de freinage — immobilisé atelier', location: 'Atelier base' }),
    V('01999-118-30', 'Toyota Hilux 2.4', { mileage: 132_000, fuelLevel: 90, insuranceExpiry: addDays(n, 45), inspectionExpiry: addDays(n, 75), oilChangeDue: addDays(n, 25), location: 'Base HMD' }),
    V('04021-122-30', 'Nissan Navara', { status: 'maintenance', mileage: 58_700, insuranceExpiry: addDays(n, 300), inspectionExpiry: addDays(n, 300), problems: 'Vidange + filtres en cours', location: 'Atelier base' }),
    V('02788-120-30', 'Toyota Coaster (bus 30 places)', { driver: 'Sofiane Kaci', mileage: 221_500, fuelLevel: 40, insuranceExpiry: addDays(n, 13), inspectionExpiry: addDays(n, 180), location: 'Base HMD' })
  ];
  await db.vehicles.bulkPut(vehicles);
  const [lc, hilux, actros, kerax, hilux2, navara, coaster] = vehicles;

  // Keys
  const k1 = await createKey({ demo, description: 'Bureau gestion de parc', category: 'office', location: 'Porte-clés' }, me);
  await createKey({ demo, description: 'Chambre 14 — Bloc B', category: 'room', ownership: 'personal' }, me);
  await createKey({ demo, description: 'Armoire documents véhicules', category: 'company' }, me);
  const kLc = await createKey({ demo, description: 'Clé Land Cruiser', category: 'vehicle', vehicleReg: lc.reg }, me);
  const kH2 = await createKey({ demo, description: 'Clé Hilux (double)', category: 'vehicle', vehicleReg: hilux2.reg }, me);
  const kNav = await createKey({ demo, description: 'Clé Navara', category: 'vehicle', vehicleReg: navara.reg }, me);
  const kAct = await createKey({ demo, description: 'Clé Actros', category: 'vehicle', vehicleReg: actros.reg }, me);
  const kCo = await createKey({ demo, description: 'Clé Coaster', category: 'vehicle', vehicleReg: coaster.reg }, me);
  await createKey({ demo, description: 'Magasin pièces de rechange', category: 'company', location: 'Bureau' }, me);
  await createKey({ demo, description: 'Clés personnelles (maison)', category: 'personal', ownership: 'personal' }, me);
  await moveKey(kAct, 'handover', { to: 'Karim Benali', toRole: 'driver', expectedReturnAt: atTime(n, 18) }, me);
  await moveKey(kNav, 'handover', { to: 'Samir Ouali', toRole: 'manager', expectedReturnAt: n - 2 * HOUR, notes: 'Pour vidange' }, me);
  await moveKey(kCo, 'stored', { location: 'Boîte à clés bureau' }, me);
  await moveKey(kH2, 'handover', { to: 'Rachid Belkacem', toRole: 'driver', expectedReturnAt: n + 2 * HOUR }, me);
  void k1; void kLc;
  const demoKeyIds = new Set((await db.keys.toArray()).filter((k) => k.demo).map((k) => k.id));
  await db.keyMoves.filter((m) => demoKeyIds.has(m.keyId)).modify({ demo: true });

  // Tasks
  const T = (p: Parameters<typeof createTask>[0]) => createTask({ demo, ...p }, t('hist.created'));
  const tRep = await T({ title: 'Rapport hebdomadaire consommation carburant', category: 'report', urgency: 3, impact: 4, deadline: atTime(n, 15), requester: 'Farid Zerrouki', estMinutes: 60, status: 'todo', nextAction: 'Extraire les bons de carburant de la semaine' });
  await T({ title: 'Vidange Hilux ' + hilux.reg, category: 'maintenance', urgency: 3, impact: 3, vehicleId: hilux.id, deadline: addDays(n, 3), assignee: 'Samir Ouali', status: 'delegated', followUpAt: n - 30 * MIN, approver: 'Farid Zerrouki', estMinutes: 15 });
  await T({ title: 'Renouveler assurance Land Cruiser', category: 'admin', urgency: 4, impact: 4, vehicleId: lc.id, deadline: addDays(n, 2), estMinutes: 45, status: 'todo', document: 'Attestation assurance 2026' });
  await T({ title: 'Contrôle technique Actros expiré — planifier', category: 'admin', urgency: 5, impact: 5, safety: true, vehicleId: actros.id, deadline: n - 3 * HOUR, status: 'todo', estMinutes: 30 });
  const tPart = await T({ title: 'Commander kit plaquettes + flexible frein Kerax', category: 'parts', urgency: 4, impact: 5, safety: true, vehicleId: kerax.id, assignee: 'Rachid Belkacem', status: 'waiting', deadline: addDays(n, 1), nextAction: 'Relancer fournisseur Ouargla' });
  await T({ title: 'Réparer circuit de freinage Kerax', category: 'maintenance', urgency: 4, impact: 5, safety: true, vehicleId: kerax.id, assignee: 'Samir Ouali', status: 'blocked', dependsOn: [tPart.id], deadline: addDays(n, 2) });
  await T({ title: 'Planning chauffeurs semaine prochaine', category: 'drivers', urgency: 2, impact: 4, deadline: addDays(n, 4), estMinutes: 40, status: 'todo' });
  await T({ title: 'Réunion sécurité routière', category: 'appointment', urgency: 3, impact: 3, deadline: atTime(n, 14, 0), status: 'todo', requester: 'Yacine Hamidi' });
  await T({ title: 'Remplacer chauffeur absent (Nadir) sur rotation puits', category: 'personnel', urgency: 5, impact: 4, deadline: n + HOUR, status: 'doing' });
  await T({ title: 'Classer factures atelier du mois', category: 'office', urgency: 1, impact: 2, status: 'new' });
  await T({ title: 'Relevé kilométrique de toute la flotte', category: 'fleet', urgency: 2, impact: 3, recurrence: 'weekly', deadline: atTime(addDays(n, 1), 10), estMinutes: 30, status: 'todo' });
  await T({ title: 'Vérifier niveaux carburant flotte', category: 'fuel', urgency: 3, impact: 3, recurrence: 'daily', deadline: atTime(n, 9), status: 'done', completedAt: atTime(n, 8, 40) });
  await T({ title: 'Préparer dossier sinistre rétroviseur Coaster', category: 'admin', urgency: 2, impact: 2, vehicleId: coaster.id, status: 'done', completedAt: n - 2 * HOUR });
  void tRep;

  // Calls & requests
  const C = (p: Parameters<typeof createCall>[0]) => createCall({ demo, ...p });
  await C({ callerName: 'Karim Benali', phone: '0550 00 00 02', subject: 'Panne climatisation Actros', request: 'La clim ne fonctionne plus, 46°C en cabine', vehicleId: actros.id, urgency: 'high', callbackRequired: true, callbackAt: n - 20 * MIN, at: n - 2 * HOUR });
  await C({ callerName: 'Farid Zerrouki', phone: '0550 00 00 01', subject: 'Véhicule pour visite client demain', request: 'Besoin d’un 4x4 + chauffeur demain 07h00', urgency: 'normal', callbackRequired: true, callbackAt: n + 2 * HOUR, at: n - 40 * MIN });
  await C({ kind: 'request', callerName: 'Leila Mansouri', subject: 'Liste des chauffeurs en repos', request: 'Envoyer la liste des repos du mois pour la paie', urgency: 'normal', at: n - 26 * HOUR, responsible: undefined });
  await C({ callerName: 'Rachid Belkacem', phone: '0550 00 00 06', subject: 'Clé du magasin', request: 'Besoin de la clé du magasin à 15h', urgency: 'low', callbackRequired: false, status: 'resolved', at: n - 5 * HOUR, resolvedAt: n - 4 * HOUR });
  await C({ callerName: 'Station Naftal Hassi Messaoud', phone: '029 00 00 00', subject: 'Confirmation bons carburant', urgency: 'normal', callbackRequired: true, callbackAt: atTime(addDays(n, 1), 9), at: n - 3 * HOUR });

  // Incidents
  await createIncident({ demo, title: 'Kerax immobilisé — fuite de frein', category: 'breakdown', severity: 'high', safety: true, vehicleId: kerax.id, location: 'Atelier base', at: n - 26 * HOUR, responsible: 'Samir Ouali', immediateAction: 'Véhicule consigné, citerne de remplacement louée', whys: ['Fuite de liquide de frein', 'Flexible arrière fissuré', 'Flexible d’origine jamais remplacé', 'Pas de contrôle des flexibles dans la check-list d’entretien', ''], deadline: addDays(n, 2), impact: 'Approvisionnement eau des chantiers réduit' });
  await createIncident({ demo, title: 'Chauffeur absent — rotation puits MD-412', category: 'driver_absence', severity: 'medium', at: n - 3 * HOUR, responsible: me });
  await createIncident({ demo, title: 'Retard livraison carburant chantier', category: 'fuel', severity: 'low', at: today - 3 * DAY, status: 'resolved', resolvedAt: today - 3 * DAY + 5 * HOUR, rootCause: 'Bon de commande signé en retard', corrective: 'Signature électronique validée', whys: ['', '', '', '', ''] });

  // Notes
  await addNote({ demo, text: 'Rappeler le garage Toyota pour le devis', kind: 'reminder', remindAt: n + HOUR });
  await addNote({ demo, text: 'Décision : citerne de remplacement louée 3 jours pour couvrir l’indisponibilité du Kerax', kind: 'decision', at: n - 25 * HOUR });
  await addNote({ demo, text: 'Idée : boîte à clés à code pour le parking de nuit', kind: 'note' });
  // Petty cash: fund received from the base manager, then daily expenses (no receipt photos in demo data)
  await createCashIn({ demo, amount: 50000, from: 'Farid Zerrouki', date: atTime(addDays(n, -6), 8, 15), method: 'cash', reference: 'Avance caisse décembre', note: 'Caisse de menues dépenses parc' });
  await createCashIn({ demo, amount: 20000, from: 'Farid Zerrouki', date: atTime(addDays(n, -2), 8, 30), method: 'cash', reference: 'Complément' });
  const X = (p: Parameters<typeof createExpense>[0]) => createExpense({ demo, ...p });
  await X({ amount: 6400, description: 'Gasoil Land Cruiser (service urgent)', category: 'fuel', quantity: 220, unit: 'L', supplier: 'Station Naftal Hassi Messaoud', docType: 'ticket', voucherNo: 'T-88412', vehicleId: lc.id, beneficiary: 'Sofiane Kaci', date: atTime(addDays(n, -6), 10, 5) });
  await X({ amount: 3500, description: 'Plaquettes de frein avant', category: 'parts', quantity: 1, unit: 'jeu', supplier: 'Pièces Auto El Badr', supplierRef: 'RC 30/00-1234567', docType: 'facture', voucherNo: 'F-2026-0912', vehicleId: hilux2.id, beneficiary: 'Atelier', date: atTime(addDays(n, -5), 11, 20) });
  await X({ amount: 1200, description: 'Eau minérale pour mission terrain (12 packs)', category: 'water', quantity: 12, unit: 'pack', supplier: 'Superette Ennour', docType: 'btc', voucherNo: 'BTC-5521', beneficiary: 'Équipe puits MD-412', date: atTime(addDays(n, -4), 7, 40) });
  await X({ amount: 900, description: 'Lavage Coaster', category: 'washing', supplier: 'Lavage Sahara', docType: 'ticket', vehicleId: coaster.id, date: atTime(addDays(n, -3), 16, 10) });
  await X({ amount: 2650, description: 'Ramettes papier A4 + classeurs', category: 'office', quantity: 5, unit: 'u', supplier: 'Librairie El Nour', docType: 'facture', voucherNo: 'F-778', beneficiary: 'Bureau', date: atTime(addDays(n, -2), 10, 0) });
  await X({ amount: 4800, description: 'Huile moteur 15W40 (2 bidons de 20 L)', category: 'lubricants', quantity: 40, unit: 'L', supplier: 'Pièces Auto El Badr', docType: 'bl', voucherNo: 'BL-3310', vehicleId: navara.id, beneficiary: 'Atelier', date: atTime(addDays(n, -1), 9, 15) });
  await X({ amount: 1500, description: 'Timbres fiscaux dossier assurance', category: 'admin_fees', docType: 'none', beneficiary: 'Administration', date: atTime(n, 9, 30) });
  await X({ amount: 750, description: 'Réparation crevaison', category: 'tyres', supplier: 'Vulcanisateur Hassi Messaoud', docType: 'ticket', vehicleId: actros.id, beneficiary: 'Karim Benali', date: atTime(n, 11, 0) });

  // charging demo
  await db.equipment.update('eq-powerbank', { lastChargedAt: n - 30 * HOUR });
  await db.equipment.update('eq-phone', { lastChargedAt: n - 6 * HOUR });
  await setMeta('demoLoaded', true);
}

export async function clearDemo() {
  for (const tbl of [db.tasks, db.calls, db.keys, db.keyMoves, db.people, db.vehicles, db.incidents, db.notes, db.expenses, db.cashIns, db.cashCloses, db.attachments] as const) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (tbl as any).filter((r: { demo?: boolean }) => r.demo).delete();
  }
  // movements recorded later on demo keys
  const keyIds = new Set((await db.keys.toArray()).map((k) => k.id));
  await db.keyMoves.filter((m) => !keyIds.has(m.keyId)).delete();
  await setMeta('demoLoaded', false);
}
