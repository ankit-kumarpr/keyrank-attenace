import { subDays, subMonths, formatISO } from 'date-fns'

const now = new Date()

export const DEMO_CREDENTIALS = {
  email: 'admin@keyrank.com',
  password: 'Admin@123',
}

export const departmentsSeed = [
  { id: 'dept-eng', name: 'Engineering', code: 'ENG', description: 'Product development and platform engineering', createdAt: formatISO(subMonths(now, 24)) },
  { id: 'dept-hr', name: 'Human Resources', code: 'HR', description: 'People operations, culture, and talent', createdAt: formatISO(subMonths(now, 20)) },
  { id: 'dept-fin', name: 'Finance & Accounts', code: 'FIN', description: 'Financial planning, accounting, and payroll', createdAt: formatISO(subMonths(now, 18)) },
  { id: 'dept-mkt', name: 'Marketing', code: 'MKT', description: 'Brand, growth, and demand generation', createdAt: formatISO(subMonths(now, 16)) },
  { id: 'dept-ops', name: 'Operations', code: 'OPS', description: 'Business operations and supply chain', createdAt: formatISO(subMonths(now, 14)) },
  { id: 'dept-cs', name: 'Customer Success', code: 'CS', description: 'Client relationships and support', createdAt: formatISO(subMonths(now, 12)) },
  { id: 'dept-legal', name: 'Legal & Compliance', code: 'LEG', description: 'Regulatory compliance and contracts', createdAt: formatISO(subMonths(now, 10)) },
]

export const designationsSeed = [
  { id: 'des-se', name: 'Software Engineer', departmentId: 'dept-eng', level: 'L3', createdAt: formatISO(subMonths(now, 22)) },
  { id: 'des-sse', name: 'Senior Software Engineer', departmentId: 'dept-eng', level: 'L4', createdAt: formatISO(subMonths(now, 21)) },
  { id: 'des-tl', name: 'Tech Lead', departmentId: 'dept-eng', level: 'L5', createdAt: formatISO(subMonths(now, 20)) },
  { id: 'des-em', name: 'Engineering Manager', departmentId: 'dept-eng', level: 'M1', createdAt: formatISO(subMonths(now, 19)) },
  { id: 'des-qa', name: 'QA Engineer', departmentId: 'dept-eng', level: 'L3', createdAt: formatISO(subMonths(now, 18)) },
  { id: 'des-hre', name: 'HR Executive', departmentId: 'dept-hr', level: 'L2', createdAt: formatISO(subMonths(now, 17)) },
  { id: 'des-hrm', name: 'HR Manager', departmentId: 'dept-hr', level: 'M1', createdAt: formatISO(subMonths(now, 16)) },
  { id: 'des-ta', name: 'Talent Acquisition Specialist', departmentId: 'dept-hr', level: 'L3', createdAt: formatISO(subMonths(now, 15)) },
  { id: 'des-acc', name: 'Accountant', departmentId: 'dept-fin', level: 'L2', createdAt: formatISO(subMonths(now, 14)) },
  { id: 'des-fm', name: 'Finance Manager', departmentId: 'dept-fin', level: 'M1', createdAt: formatISO(subMonths(now, 13)) },
  { id: 'des-pay', name: 'Payroll Specialist', departmentId: 'dept-fin', level: 'L3', createdAt: formatISO(subMonths(now, 12)) },
  { id: 'des-mke', name: 'Marketing Executive', departmentId: 'dept-mkt', level: 'L2', createdAt: formatISO(subMonths(now, 11)) },
  { id: 'des-cs', name: 'Content Strategist', departmentId: 'dept-mkt', level: 'L3', createdAt: formatISO(subMonths(now, 10)) },
  { id: 'des-dmm', name: 'Digital Marketing Manager', departmentId: 'dept-mkt', level: 'M1', createdAt: formatISO(subMonths(now, 9)) },
  { id: 'des-oc', name: 'Operations Coordinator', departmentId: 'dept-ops', level: 'L2', createdAt: formatISO(subMonths(now, 8)) },
  { id: 'des-scm', name: 'Supply Chain Manager', departmentId: 'dept-ops', level: 'M1', createdAt: formatISO(subMonths(now, 7)) },
  { id: 'des-csm', name: 'Customer Success Manager', departmentId: 'dept-cs', level: 'M1', createdAt: formatISO(subMonths(now, 6)) },
  { id: 'des-sup', name: 'Support Engineer', departmentId: 'dept-cs', level: 'L3', createdAt: formatISO(subMonths(now, 5)) },
  { id: 'des-lc', name: 'Legal Counsel', departmentId: 'dept-legal', level: 'M1', createdAt: formatISO(subMonths(now, 4)) },
]

const employeesRaw = [
  ['Arjun', 'Sharma', 'arjun.sharma@keyrank.com', 'dept-eng', 'des-em', 'active', 26, 1450000],
  ['Priya', 'Nair', 'priya.nair@keyrank.com', 'dept-eng', 'des-tl', 'active', 18, 1180000],
  ['Rahul', 'Verma', 'rahul.verma@keyrank.com', 'dept-eng', 'des-sse', 'active', 12, 980000],
  ['Ananya', 'Iyer', 'ananya.iyer@keyrank.com', 'dept-eng', 'des-se', 'active', 8, 720000],
  ['Vikram', 'Patel', 'vikram.patel@keyrank.com', 'dept-eng', 'des-se', 'active', 6, 680000],
  ['Sneha', 'Reddy', 'sneha.reddy@keyrank.com', 'dept-eng', 'des-qa', 'active', 14, 750000],
  ['Karthik', 'Menon', 'karthik.menon@keyrank.com', 'dept-eng', 'des-sse', 'on_leave', 22, 1020000],
  ['Divya', 'Kulkarni', 'divya.kulkarni@keyrank.com', 'dept-eng', 'des-se', 'active', 4, 650000],
  ['Aditya', 'Gupta', 'aditya.gupta@keyrank.com', 'dept-hr', 'des-hrm', 'active', 30, 1320000],
  ['Meera', 'Joshi', 'meera.joshi@keyrank.com', 'dept-hr', 'des-ta', 'active', 16, 820000],
  ['Sanjay', 'Rao', 'sanjay.rao@keyrank.com', 'dept-hr', 'des-hre', 'active', 9, 580000],
  ['Pooja', 'Singh', 'pooja.singh@keyrank.com', 'dept-hr', 'des-hre', 'inactive', 24, 540000],
  ['Nikhil', 'Chopra', 'nikhil.chopra@keyrank.com', 'dept-fin', 'des-fm', 'active', 28, 1380000],
  ['Lakshmi', 'Krishnan', 'lakshmi.krishnan@keyrank.com', 'dept-fin', 'des-pay', 'active', 11, 780000],
  ['Rohan', 'Desai', 'rohan.desai@keyrank.com', 'dept-fin', 'des-acc', 'active', 7, 620000],
  ['Kavya', 'Pillai', 'kavya.pillai@keyrank.com', 'dept-fin', 'des-acc', 'active', 5, 590000],
  ['Amit', 'Bose', 'amit.bose@keyrank.com', 'dept-mkt', 'des-dmm', 'active', 26, 1250000],
  ['Ishita', 'Malhotra', 'ishita.malhotra@keyrank.com', 'dept-mkt', 'des-cs', 'active', 15, 880000],
  ['Suresh', 'Naidu', 'suresh.naidu@keyrank.com', 'dept-mkt', 'des-mke', 'active', 10, 640000],
  ['Tanvi', 'Agarwal', 'tanvi.agarwal@keyrank.com', 'dept-mkt', 'des-mke', 'active', 3, 580000],
  ['Harish', 'Sundaram', 'harish.sundaram@keyrank.com', 'dept-ops', 'des-scm', 'active', 20, 1150000],
  ['Neha', 'Bansal', 'neha.bansal@keyrank.com', 'dept-ops', 'des-oc', 'active', 8, 560000],
  ['Gaurav', 'Thakur', 'gaurav.thakur@keyrank.com', 'dept-ops', 'des-oc', 'active', 6, 520000],
  ['Shreya', 'Mukherjee', 'shreya.mukherjee@keyrank.com', 'dept-cs', 'des-csm', 'active', 19, 1080000],
  ['Manish', 'Kapoor', 'manish.kapoor@keyrank.com', 'dept-cs', 'des-sup', 'active', 13, 760000],
  ['Ritu', 'Chatterjee', 'ritu.chatterjee@keyrank.com', 'dept-cs', 'des-sup', 'active', 7, 690000],
  ['Deepak', 'Yadav', 'deepak.yadav@keyrank.com', 'dept-cs', 'des-sup', 'on_leave', 5, 670000],
  ['Ayesha', 'Khan', 'ayesha.khan@keyrank.com', 'dept-legal', 'des-lc', 'active', 17, 1420000],
  ['Varun', 'Sethi', 'varun.sethi@keyrank.com', 'dept-eng', 'des-qa', 'active', 9, 710000],
  ['Nisha', 'Oberoi', 'nisha.oberoi@keyrank.com', 'dept-eng', 'des-se', 'active', 2, 640000],
  ['Rajesh', 'Pandey', 'rajesh.pandey@keyrank.com', 'dept-fin', 'des-pay', 'active', 4, 600000],
  ['Swati', 'Deshmukh', 'swati.deshmukh@keyrank.com', 'dept-hr', 'des-ta', 'active', 6, 790000],
]

export const employeesSeed = employeesRaw.map((row, i) => {
  const [firstName, lastName, email, departmentId, designationId, status, joinMonths, salary] = row
  const joinDate = formatISO(subMonths(now, joinMonths), { representation: 'date' })
  const phone = `+91 ${9000000000 + i * 137891}`
  return {
    id: `emp-${String(i + 1).padStart(3, '0')}`,
    firstName,
    lastName,
    email,
    phone,
    departmentId,
    designationId,
    status,
    joinDate,
    salary,
    location: ['Bengaluru', 'Mumbai', 'Pune', 'Hyderabad', 'Delhi NCR', 'Chennai'][i % 6],
    createdAt: formatISO(subMonths(now, joinMonths)),
    updatedAt: formatISO(subDays(now, i % 14)),
  }
})

export const activitiesSeed = [
  { id: 'act-001', type: 'employee', message: 'Nisha Oberoi joined Engineering as Software Engineer', createdAt: formatISO(subDays(now, 2)) },
  { id: 'act-002', type: 'employee', message: 'Tanvi Agarwal profile updated', createdAt: formatISO(subDays(now, 3)) },
  { id: 'act-003', type: 'department', message: 'Legal & Compliance department created', createdAt: formatISO(subDays(now, 5)) },
  { id: 'act-004', type: 'designation', message: 'Support Engineer designation added to Customer Success', createdAt: formatISO(subDays(now, 6)) },
  { id: 'act-005', type: 'employee', message: 'Karthik Menon marked as on leave', createdAt: formatISO(subDays(now, 7)) },
  { id: 'act-006', type: 'report', message: 'Monthly headcount report exported', createdAt: formatISO(subDays(now, 8)) },
  { id: 'act-007', type: 'employee', message: 'Swati Deshmukh transferred to Talent Acquisition', createdAt: formatISO(subDays(now, 9)) },
  { id: 'act-008', type: 'employee', message: 'Rajesh Pandey added to Finance & Accounts', createdAt: formatISO(subDays(now, 10)) },
]

export const defaultProfile = {
  firstName: 'Keyrank',
  lastName: 'Administrator',
  email: DEMO_CREDENTIALS.email,
  phone: '+91 9876543210',
  role: 'Super Admin',
  department: 'Human Resources',
  bio: 'Enterprise HRMS administrator for Keyrank workforce operations.',
  avatarInitials: 'KA',
  password: DEMO_CREDENTIALS.password,
}

export function createSeedData() {
  return {
    departments: [...departmentsSeed],
    designations: [...designationsSeed],
    employees: [...employeesSeed],
    activities: [...activitiesSeed],
  }
}

export function employeeGrowthSeries(employees) {
  const months = []
  for (let i = 11; i >= 0; i--) {
    const d = subMonths(now, i)
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
    const end = subMonths(now, i - 1)
    const count = employees.filter((e) => new Date(e.joinDate) < end).length
    months.push({ month: label, count })
  }
  return months
}