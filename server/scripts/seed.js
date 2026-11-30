// scripts/seed.js
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../src/models/User');
const EmployeeProfile = require('../src/models/EmployeeProfile');
const Department = require('../src/models/Department');
const ShiftTemplate = require('../src/models/ShiftTemplate');
const ShiftRequirement = require('../src/models/ShiftRequirement');
const SchedulingRule = require('../src/models/SchedulingRule');
const LeaveRequest = require('../src/models/LeaveRequest');
const Availability = require('../src/models/Availability');
const logger = console;

const DEPARTMENTS = [
  { name: 'Emergency',              code: 'ED',   color: '#ef4444', permittedRoles: ['Doctor', 'Nurse'],                             description: '24/7 Emergency care and resuscitation' },
  { name: 'ICU',                    code: 'ICU',  color: '#8b5cf6', permittedRoles: ['Doctor', 'Nurse'],                             description: 'Intensive and critical care unit' },
  { name: 'General Ward',           code: 'GW',   color: '#3b82f6', permittedRoles: ['Doctor', 'Nurse'],                             description: 'Inpatient general medical care' },
  { name: 'Operation Theatre (OT)', code: 'OT',   color: '#06b6d4', permittedRoles: ['Doctor', 'Nurse', 'Technician'],               description: 'Surgical suites and operative care' },
  { name: 'Pediatrics',             code: 'PED',  color: '#ec4899', permittedRoles: ['Doctor', 'Nurse'],                             description: 'Infant, child, and adolescent care' },
  { name: 'Cardiology',             code: 'CARD', color: '#f43f5e', permittedRoles: ['Doctor', 'Nurse'],                             description: 'Cardiac care and telemetry' },
  { name: 'Neurology',              code: 'NEUR', color: '#a855f7', permittedRoles: ['Doctor', 'Nurse'],                             description: 'Neurological sciences and stroke care' },
  { name: 'Radiology',              code: 'RAD',  color: '#14b8a6', permittedRoles: ['Doctor', 'Technician'],                        description: 'Diagnostic imaging, MRI, CT, and X-ray' },
  { name: 'Laboratory',             code: 'LAB',  color: '#10b981', permittedRoles: ['Doctor', 'Technician'],                        description: 'Pathology and clinical laboratory testing' },
  { name: 'Pharmacy',               code: 'PHR',  color: '#f59e0b', permittedRoles: ['Pharmacist'],                                  description: 'Medicines dispensing and clinical pharmacy' },
  { name: 'Administration',         code: 'ADM',  color: '#475569', permittedRoles: ['Admin Staff'],                                 description: 'Hospital workforce and administration' },
];

const SCHEDULING_RULES = [
  { name: 'Minimum Rest Hours', description: 'Mandatory rest gap between shifts', category: 'rest', ruleKey: 'min_rest_hours', value: 11.0, unit: 'hours', isHardConstraint: true },
  { name: 'Maximum Weekly Hours', description: 'Standard max contracted working hours per week', category: 'hours', ruleKey: 'max_hours_per_week', value: 48.0, unit: 'hours', isHardConstraint: true },
  { name: 'Max Consecutive Days', description: 'Maximum consecutive duty days allowed', category: 'consecutive', ruleKey: 'max_consecutive_days', value: 6, unit: 'days', isHardConstraint: true },
  { name: 'Max Night Shifts Per Week', description: 'Fatigue safeguard for night duty limits', category: 'consecutive', ruleKey: 'max_night_shifts_per_week', value: 3, unit: 'shifts', isHardConstraint: false },
  { name: 'Fairness Weight - Night', description: 'Penalty weight for night shift distribution imbalance', category: 'fairness', ruleKey: 'fairness_weight_night', value: 1.5, unit: 'weight', isHardConstraint: false },
  { name: 'Fairness Weight - Weekend', description: 'Penalty weight for weekend shift distribution imbalance', category: 'fairness', ruleKey: 'fairness_weight_weekend', value: 1.2, unit: 'weight', isHardConstraint: false },
  { name: 'Fairness Weight - Overtime', description: 'Weight for overtime fairness in objective function', category: 'fairness', ruleKey: 'fairness_weight_overtime', value: 1.0, unit: 'weight', isHardConstraint: false },
];

const DEMO_EMPLOYEES = [
  // ── Admins & Department Managers ──
  { user: { firstName:'Admin',    lastName:'User',        email:'admin@hospital.com',        role:'admin',    employeeId:'EMP001' }, profile: { jobCategory:'Admin Staff', jobTitle:'System Administrator',       deptCode:'ADM' } },
  { user: { firstName:'Sarah',    lastName:'Chen',        email:'s.chen@hospital.com',       role:'manager',  employeeId:'EMP002' }, profile: { jobCategory:'Doctor',      jobTitle:'ED Department Head',         deptCode:'ED'  } },
  { user: { firstName:'Michael',  lastName:'Okafor',      email:'m.okafor@hospital.com',     role:'manager',  employeeId:'EMP003' }, profile: { jobCategory:'Nurse',       jobTitle:'ICU Nurse Manager',         deptCode:'ICU' } },
  { user: { firstName:'Maheshwar',lastName:'Rao',         email:'m.rao@hospital.com',        role:'admin',    employeeId:'EMP004' }, profile: { jobCategory:'Admin Staff', jobTitle:'Workforce Operations Admin', deptCode:'ADM' } },

  // ── Emergency Department (ED) ──
  { user: { firstName:'Priya',    lastName:'Sharma',      email:'p.sharma@hospital.com',     role:'employee', employeeId:'EMP005' }, profile: { jobCategory:'Doctor',      jobTitle:'Emergency Physician',        deptCode:'ED',  skills:['emergency_medicine','trauma'], qualifications:['MBBS','Emergency Medicine'] } },
  { user: { firstName:'Arjun',    lastName:'Kapoor',      email:'a.kapoor@hospital.com',     role:'employee', employeeId:'EMP006' }, profile: { jobCategory:'Doctor',      jobTitle:'Trauma Specialist Physician',deptCode:'ED',  skills:['emergency_medicine','trauma'], qualifications:['MBBS','Emergency Medicine'] } },
  { user: { firstName:'Rohan',    lastName:'Verma',       email:'r.verma@hospital.com',      role:'employee', employeeId:'EMP007' }, profile: { jobCategory:'Doctor',      jobTitle:'Emergency Registrar',        deptCode:'ED',  skills:['emergency_medicine'], qualifications:['MBBS'] } },
  { user: { firstName:'Ananya',   lastName:'Deshmukh',    email:'a.deshmukh@hospital.com',   role:'employee', employeeId:'EMP008' }, profile: { jobCategory:'Nurse',       jobTitle:'Senior Triage Nurse',        deptCode:'ED',  skills:['triage','IV_therapy','cardiac_monitoring'], qualifications:['RN','BLS','ACLS'] } },
  { user: { firstName:'Suresh',   lastName:'Nair',        email:'s.nair@hospital.com',       role:'employee', employeeId:'EMP009' }, profile: { jobCategory:'Nurse',       jobTitle:'Emergency Staff Nurse',      deptCode:'ED',  skills:['triage','wound_care'], qualifications:['RN','BLS'] } },
  { user: { firstName:'Deepa',    lastName:'Pillai',      email:'d.pillai@hospital.com',     role:'employee', employeeId:'EMP010' }, profile: { jobCategory:'Nurse',       jobTitle:'Emergency Staff Nurse',      deptCode:'ED',  skills:['triage','IV_therapy'], qualifications:['RN','BLS'] } },
  { user: { firstName:'Fatima',   lastName:'Hassan',      email:'f.hassan@hospital.com',     role:'employee', employeeId:'EMP011' }, profile: { jobCategory:'Nurse',       jobTitle:'Emergency Staff Nurse',      deptCode:'ED',  skills:['triage','IV_therapy'], qualifications:['RN','BLS'] } },

  // ── Intensive Care Unit (ICU) ──
  { user: { firstName:'Vikramaditya', lastName:'Sen',     email:'v.sen@hospital.com',        role:'employee', employeeId:'EMP012' }, profile: { jobCategory:'Doctor',      jobTitle:'Chief Intensivist',          deptCode:'ICU', skills:['critical_care','ventilator_management'], qualifications:['MBBS','MD','FCICM'] } },
  { user: { firstName:'Aakash',   lastName:'Mukherjee',   email:'a.mukherjee@hospital.com',  role:'employee', employeeId:'EMP013' }, profile: { jobCategory:'Doctor',      jobTitle:'Critical Care Specialist',   deptCode:'ICU', skills:['critical_care','ventilator_management'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Rajesh',   lastName:'Kumar',       email:'r.kumar@hospital.com',      role:'employee', employeeId:'EMP014' }, profile: { jobCategory:'Nurse',       jobTitle:'Senior ICU Nurse',           deptCode:'ICU', skills:['ICU_care','ventilator_management','cardiac_monitoring'], qualifications:['RN','BLS','ACLS','CCRN'] } },
  { user: { firstName:'Sunita',   lastName:'Patel',       email:'s.patel@hospital.com',      role:'employee', employeeId:'EMP015' }, profile: { jobCategory:'Nurse',       jobTitle:'Critical Care Nurse',        deptCode:'ICU', skills:['ICU_care','ventilator_management'], qualifications:['RN','BLS','CCRN'] } },
  { user: { firstName:'Meera',    lastName:'Nambiar',     email:'m.nambiar@hospital.com',    role:'employee', employeeId:'EMP016' }, profile: { jobCategory:'Nurse',       jobTitle:'Ventilator ICU Nurse',       deptCode:'ICU', skills:['ICU_care','ventilator_management'], qualifications:['RN','BLS'] } },
  { user: { firstName:'David',    lastName:'Osei',        email:'d.osei@hospital.com',       role:'employee', employeeId:'EMP017' }, profile: { jobCategory:'Nurse',       jobTitle:'ICU Staff Nurse',            deptCode:'ICU', skills:['ICU_care','IV_therapy'], qualifications:['RN','BLS'] } },

  // ── General Ward (GW) ──
  { user: { firstName:'Arvind',   lastName:'Swaminathan', email:'a.swaminathan@hospital.com', role:'employee', employeeId:'EMP018' }, profile: { jobCategory:'Doctor',      jobTitle:'Consultant Physician',       deptCode:'GW',  skills:['general_medicine'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Kavita',   lastName:'Reddy',       email:'k.reddy@hospital.com',      role:'employee', employeeId:'EMP019' }, profile: { jobCategory:'Doctor',      jobTitle:'Internal Medicine Doctor',   deptCode:'GW',  skills:['general_medicine'], qualifications:['MBBS'] } },
  { user: { firstName:'Lakshmi',  lastName:'Narayan',     email:'l.narayan@hospital.com',    role:'employee', employeeId:'EMP020' }, profile: { jobCategory:'Nurse',       jobTitle:'Ward In-Charge Sister',      deptCode:'GW',  skills:['general_nursing','IV_therapy'], qualifications:['RN','BLS'] } },
  { user: { firstName:'Manoj',    lastName:'Joshi',       email:'m.joshi@hospital.com',      role:'employee', employeeId:'EMP021' }, profile: { jobCategory:'Nurse',       jobTitle:'Ward Staff Nurse',           deptCode:'GW',  skills:['general_nursing','wound_care'], qualifications:['RN'] } },
  { user: { firstName:'Pooja',    lastName:'Hegde',       email:'p.hegde@hospital.com',      role:'employee', employeeId:'EMP022' }, profile: { jobCategory:'Nurse',       jobTitle:'Ward Staff Nurse',           deptCode:'GW',  skills:['general_nursing','IV_therapy'], qualifications:['RN'] } },

  // ── Operation Theatre (OT) ──
  { user: { firstName:'Sanjay',   lastName:'Gupta',       email:'s.gupta@hospital.com',      role:'employee', employeeId:'EMP023' }, profile: { jobCategory:'Doctor',      jobTitle:'Consultant Anesthesiologist',deptCode:'OT',  skills:['anesthesia','critical_care'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Neha',     lastName:'Singhal',     email:'n.singhal@hospital.com',    role:'employee', employeeId:'EMP024' }, profile: { jobCategory:'Doctor',      jobTitle:'General & Laparoscopic Surg',deptCode:'OT',  skills:['surgery','trauma'], qualifications:['MBBS','MS'] } },
  { user: { firstName:'Harish',   lastName:'Rao',         email:'h.rao@hospital.com',        role:'employee', employeeId:'EMP025' }, profile: { jobCategory:'Nurse',       jobTitle:'Surgical Scrub Nurse',       deptCode:'OT',  skills:['scrub_nurse','sterile_technique'], qualifications:['RN','BLS'] } },
  { user: { firstName:'Divya',    lastName:'Balakrishnan',email:'d.balakrishnan@hospital.com',role:'employee', employeeId:'EMP026' }, profile: { jobCategory:'Nurse',       jobTitle:'Recovery Room Nurse',        deptCode:'OT',  skills:['post_op_care','cardiac_monitoring'], qualifications:['RN','ACLS'] } },
  { user: { firstName:'Ramesh',   lastName:'Chawla',      email:'r.chawla@hospital.com',     role:'employee', employeeId:'EMP027' }, profile: { jobCategory:'Technician',  jobTitle:'Senior OT Technician',       deptCode:'OT',  skills:['anesthesia_equipment','autoclave'], qualifications:['Diploma OT Tech'] } },

  // ── Pediatrics (PED) ──
  { user: { firstName:'Aditi',    lastName:'Bhardwaj',    email:'a.bhardwaj@hospital.com',   role:'employee', employeeId:'EMP028' }, profile: { jobCategory:'Doctor',      jobTitle:'Consultant Pediatrician',    deptCode:'PED', skills:['pediatrics','neonatology'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Tarun',    lastName:'Saxena',      email:'t.saxena@hospital.com',     role:'employee', employeeId:'EMP029' }, profile: { jobCategory:'Doctor',      jobTitle:'Neonatal Registrar',         deptCode:'PED', skills:['neonatology','pediatrics'], qualifications:['MBBS','DCH'] } },
  { user: { firstName:'Shalini',  lastName:'Sundaram',    email:'s.sundaram@hospital.com',   role:'employee', employeeId:'EMP030' }, profile: { jobCategory:'Nurse',       jobTitle:'Pediatric Staff Nurse',      deptCode:'PED', skills:['pediatric_nursing','IV_therapy'], qualifications:['RN','PALS'] } },
  { user: { firstName:'Geeta',    lastName:'Menaria',     email:'g.menaria@hospital.com',    role:'employee', employeeId:'EMP031' }, profile: { jobCategory:'Nurse',       jobTitle:'Neonatal Care Nurse',        deptCode:'PED', skills:['neonatal_nursing'], qualifications:['RN','NRP'] } },

  // ── Cardiology (CARD) ──
  { user: { firstName:'Vikram',   lastName:'Mehta',       email:'v.mehta@hospital.com',      role:'employee', employeeId:'EMP032' }, profile: { jobCategory:'Doctor',      jobTitle:'Interventional Cardiologist',deptCode:'CARD',skills:['cardiology','echocardiogram'], qualifications:['MBBS','MD','DM'] } },
  { user: { firstName:'Preeti',   lastName:'Agrawal',     email:'p.agrawal@hospital.com',    role:'employee', employeeId:'EMP033' }, profile: { jobCategory:'Doctor',      jobTitle:'Non-Invasive Cardiologist',  deptCode:'CARD',skills:['cardiology','echocardiogram'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Karthik',  lastName:'Raman',       email:'k.raman@hospital.com',      role:'employee', employeeId:'EMP034' }, profile: { jobCategory:'Nurse',       jobTitle:'Cardiac ICU Nurse',          deptCode:'CARD',skills:['cardiac_monitoring','ACLS'], qualifications:['RN','ACLS'] } },
  { user: { firstName:'Swati',    lastName:'Kulkarni',    email:'s.kulkarni@hospital.com',   role:'employee', employeeId:'EMP035' }, profile: { jobCategory:'Nurse',       jobTitle:'Telemetry Ward Nurse',       deptCode:'CARD',skills:['cardiac_monitoring'], qualifications:['RN'] } },

  // ── Neurology (NEUR) ──
  { user: { firstName:'Nikhil',   lastName:'Bansal',      email:'n.bansal@hospital.com',     role:'employee', employeeId:'EMP036' }, profile: { jobCategory:'Doctor',      jobTitle:'Consultant Neurologist',     deptCode:'NEUR',skills:['neurology','neuro_critical_care'], qualifications:['MBBS','MD','DM'] } },
  { user: { firstName:'Tanvi',    lastName:'Shah',        email:'t.shah@hospital.com',       role:'employee', employeeId:'EMP037' }, profile: { jobCategory:'Doctor',      jobTitle:'Stroke Care Physician',      deptCode:'NEUR',skills:['neurology'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Ritu',     lastName:'Sengupta',    email:'r.sengupta@hospital.com',   role:'employee', employeeId:'EMP038' }, profile: { jobCategory:'Nurse',       jobTitle:'Neuro ICU Nurse',            deptCode:'NEUR',skills:['neuro_monitoring','critical_care'], qualifications:['RN','BLS'] } },

  // ── Radiology (RAD) ──
  { user: { firstName:'Alok',     lastName:'Tripathi',    email:'a.tripathi@hospital.com',   role:'employee', employeeId:'EMP039' }, profile: { jobCategory:'Doctor',      jobTitle:'Consultant Radiologist',     deptCode:'RAD', skills:['radiology','CT_reporting','MRI'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Amit',     lastName:'Pandey',      email:'a.pandey@hospital.com',     role:'employee', employeeId:'EMP040' }, profile: { jobCategory:'Technician',  jobTitle:'MRI & CT Technologist',      deptCode:'RAD', skills:['MRI','CT_scan'], qualifications:['B.Sc Radiology'] } },
  { user: { firstName:'Sangeeta', lastName:'Rao',         email:'s.rao@hospital.com',        role:'employee', employeeId:'EMP041' }, profile: { jobCategory:'Technician',  jobTitle:'X-Ray Technologist',         deptCode:'RAD', skills:['X-ray','radiation_safety'], qualifications:['DMRT'] } },

  // ── Laboratory (LAB) ──
  { user: { firstName:'Meenakshi',lastName:'Sundaram',    email:'m.sundaram@hospital.com',   role:'employee', employeeId:'EMP042' }, profile: { jobCategory:'Doctor',      jobTitle:'Clinical Pathologist',       deptCode:'LAB', skills:['histopathology','hematology'], qualifications:['MBBS','MD'] } },
  { user: { firstName:'Hassan',   lastName:'Al-Amin',     email:'h.alamin@hospital.com',     role:'employee', employeeId:'EMP043' }, profile: { jobCategory:'Technician',  jobTitle:'Senior Hematology Tech',     deptCode:'LAB', skills:['blood_analysis','microbiology'], qualifications:['MLT'] } },
  { user: { firstName:'Rahul',    lastName:'Srivastava',  email:'r.srivastava@hospital.com', role:'employee', employeeId:'EMP044' }, profile: { jobCategory:'Technician',  jobTitle:'Biochemistry Lab Tech',      deptCode:'LAB', skills:['blood_analysis','PCR'], qualifications:['DMLT'] } },

  // ── Pharmacy (PHR) ──
  { user: { firstName:'Brijesh',  lastName:'Yadav',       email:'b.yadav@hospital.com',      role:'employee', employeeId:'EMP045' }, profile: { jobCategory:'Pharmacist',  jobTitle:'Senior Inpatient Pharmacist',deptCode:'PHR', skills:['clinical_pharmacy','drug_dispensing'], qualifications:['B.Pharm','M.Pharm'] } },
  { user: { firstName:'Pallavi',  lastName:'Kulkarni',    email:'p.kulkarni@hospital.com',   role:'employee', employeeId:'EMP046' }, profile: { jobCategory:'Pharmacist',  jobTitle:'Clinical Pharmacist',        deptCode:'PHR', skills:['clinical_pharmacy','chemo_admixture'], qualifications:['PharmD'] } },
];

async function seedData(keepConnection = false) {
  try {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_URI);
      logger.log('Connected to MongoDB');
    }

    // Clear existing data
    logger.log('Clearing existing data...');
    await Promise.all([
      User.deleteMany({}),
      EmployeeProfile.deleteMany({}),
      Department.deleteMany({}),
      ShiftTemplate.deleteMany({}),
      ShiftRequirement.deleteMany({}),
      SchedulingRule.deleteMany({}),
      LeaveRequest.deleteMany({}),
      Availability.deleteMany({}),
    ]);

    // Create departments
    logger.log('Creating departments...');
    const deptDocs = await Department.insertMany(DEPARTMENTS);
    const deptByCode = {};
    deptDocs.forEach((d) => { deptByCode[d.code] = d._id; });

    // Create scheduling rules
    logger.log('Creating scheduling rules...');
    await SchedulingRule.insertMany(SCHEDULING_RULES);

    // Create shift templates
    logger.log('Creating shift templates...');
    const shiftTemplates = await ShiftTemplate.create([
      { name: 'Morning Shift', code: 'MOR', shiftType: 'morning', startTime: '06:00', endTime: '14:00', durationHours: 8, crossesMidnight: false, color: '#f59e0b', requirements: [{ role: 'Nurse', count: 1, isMandatory: true }] },
      { name: 'Evening Shift', code: 'EVE', shiftType: 'evening', startTime: '14:00', endTime: '22:00', durationHours: 8, crossesMidnight: false, color: '#3b82f6', requirements: [{ role: 'Nurse', count: 1, isMandatory: true }] },
      { name: 'Night Shift',   code: 'NGT', shiftType: 'night',   startTime: '22:00', endTime: '06:00', durationHours: 8, crossesMidnight: true,  color: '#6d28d9', requirements: [{ role: 'Nurse', count: 1, isMandatory: true }] },
    ]);
    const tplByCode = {};
    shiftTemplates.forEach((t) => { tplByCode[t.code] = t._id; });

    // Create shift requirements across hospital departments
    logger.log('Creating shift requirements...');
    const reqData = [];
    for (let dow = 0; dow <= 6; dow++) {
      // 1. ED (24/7 coverage: Doctor + Nurses)
      reqData.push({ department: deptByCode['ED'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 2, requiredSkills: ['triage'], isMandatory: true }] });
      reqData.push({ department: deptByCode['ED'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 2, requiredSkills: ['triage'], isMandatory: true }] });
      reqData.push({ department: deptByCode['ED'], shiftTemplate: tplByCode['NGT'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 2, requiredSkills: ['triage'], isMandatory: true }] });

      // 2. ICU (24/7 coverage: Doctor + ICU Nurses)
      reqData.push({ department: deptByCode['ICU'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, requiredSkills: ['critical_care'], isMandatory: true }, { role: 'Nurse', count: 2, requiredSkills: ['ICU_care'], isMandatory: true }] });
      reqData.push({ department: deptByCode['ICU'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, requiredSkills: ['critical_care'], isMandatory: true }, { role: 'Nurse', count: 2, requiredSkills: ['ICU_care'], isMandatory: true }] });
      reqData.push({ department: deptByCode['ICU'], shiftTemplate: tplByCode['NGT'], dayOfWeek: dow, roleRequirements: [{ role: 'Nurse', count: 2, requiredSkills: ['ICU_care'], isMandatory: true }] });

      // 3. General Ward (GW)
      reqData.push({ department: deptByCode['GW'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['GW'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Nurse', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['GW'], shiftTemplate: tplByCode['NGT'], dayOfWeek: dow, roleRequirements: [{ role: 'Nurse', count: 1, isMandatory: true }] });

      // 4. Operation Theatre (OT)
      reqData.push({ department: deptByCode['OT'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 1, isMandatory: true }, { role: 'Technician', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['OT'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 1, isMandatory: true }] });

      // 5. Pediatrics (PED)
      reqData.push({ department: deptByCode['PED'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['PED'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Nurse', count: 1, isMandatory: true }] });

      // 6. Cardiology (CARD)
      reqData.push({ department: deptByCode['CARD'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['CARD'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Nurse', count: 1, isMandatory: true }] });

      // 7. Neurology (NEUR)
      reqData.push({ department: deptByCode['NEUR'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Doctor', count: 1, isMandatory: true }, { role: 'Nurse', count: 1, isMandatory: true }] });

      // 8. Radiology (RAD)
      reqData.push({ department: deptByCode['RAD'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Technician', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['RAD'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Technician', count: 1, isMandatory: true }] });

      // 9. Laboratory (LAB)
      reqData.push({ department: deptByCode['LAB'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Technician', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['LAB'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Technician', count: 1, isMandatory: true }] });

      // 10. Pharmacy (PHR)
      reqData.push({ department: deptByCode['PHR'], shiftTemplate: tplByCode['MOR'], dayOfWeek: dow, roleRequirements: [{ role: 'Pharmacist', count: 1, isMandatory: true }] });
      reqData.push({ department: deptByCode['PHR'], shiftTemplate: tplByCode['EVE'], dayOfWeek: dow, roleRequirements: [{ role: 'Pharmacist', count: 1, isMandatory: true }] });
    }
    await ShiftRequirement.insertMany(reqData);

    // Create users and profiles
    logger.log('Creating employees...');
    for (const emp of DEMO_EMPLOYEES) {
      const deptId = deptByCode[emp.profile.deptCode];
      const user = await User.create({
        ...emp.user,
        password: 'Hospital@2024',
        department: deptId,
        managedDepartments: emp.user.role === 'manager' ? [deptId] : [],
        isActive: true,
      });
      await EmployeeProfile.create({
        user: user._id,
        jobCategory: emp.profile.jobCategory,
        jobTitle: emp.profile.jobTitle || emp.profile.jobCategory,
        department: deptId,
        eligibleDepartments: [],
        skills: emp.profile.skills || [],
        qualifications: emp.profile.qualifications || [],
        employmentType: 'full-time',
        employmentStatus: 'active',
        contractedHoursPerWeek: 40,
        maxHoursPerWeek: 48,
        maxHoursPerDay: 12,
        minRestHoursBetweenShifts: 11,
        preferredShifts: ['morning'],
        historicalStats: {
          nightShifts: Math.floor(Math.random() * 8),
          weekendShifts: Math.floor(Math.random() * 6),
          overtimeHours: Math.floor(Math.random() * 15),
        },
      });
    }

    // Create a sample leave request
    logger.log('Creating sample leave requests...');
    const priyaUser = await User.findOne({ email: 'p.sharma@hospital.com' });
    const nextWeek = new Date();
    nextWeek.setDate(nextWeek.getDate() + 7);
    const nextWeekEnd = new Date(nextWeek);
    nextWeekEnd.setDate(nextWeekEnd.getDate() + 2);
    await LeaveRequest.create({
      employee: priyaUser._id,
      leaveType: 'annual',
      startDate: nextWeek,
      endDate: nextWeekEnd,
      reason: 'Medical Conference Attendance',
      status: 'pending',
    });

    logger.log('\n✅ Seed complete!\n');
    logger.log('--- Demo Credentials ---');
    logger.log('Admin:       admin@hospital.com      / Hospital@2024');
    logger.log('Manager:     s.chen@hospital.com     / Hospital@2024');
    logger.log('ED Doctor:   p.sharma@hospital.com   / Hospital@2024 (Priya Sharma)');
    logger.log('ED Doctor:   a.kapoor@hospital.com   / Hospital@2024 (Arjun Kapoor)');
    logger.log('ED Nurse:    f.hassan@hospital.com   / Hospital@2024 (Fatima Hassan)');
    logger.log('ED Nurse:    a.deshmukh@hospital.com / Hospital@2024 (Ananya Deshmukh)');
    logger.log('------------------------');

  } catch (err) {
    logger.error('Seed error:', err);
    throw err;
  } finally {
    if (!keepConnection && mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

if (require.main === module) {
  require('dotenv').config();
  seedData(false);
}

module.exports = { seedData };
