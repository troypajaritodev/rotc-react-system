import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const ROLES = [
  { roleName: 'COMMANDANT', description: 'Commandant / Head Officer' },
  { roleName: 'INSTRUCTOR', description: 'Tactical Officer / Instructor' },
  { roleName: 'ADMIN_S1', description: 'ROTC Admin / S1 Personnel' },
  { roleName: 'SUPERVISOR', description: 'Office Supervisor' },
  { roleName: 'STUDENT_OP', description: 'Student Office Personnel' },
  { roleName: 'SYSTEM_ADMIN', description: 'System Administrator (Technical Only)' },
] as const;

const PERMISSIONS = [
  'users:manage',
  'users:technical',
  'personnel:assign',
  'schedules:manage',
  'schedules:view_own',
  'attendance:record_own',
  'attendance:correct',
  'duty_logs:verify',
  'duty_logs:batch_approve',
  'evaluations:submit',
  'evaluations:view_confidential',
  'evaluations:view_own_final',
  'reports:generate',
  'backups:manage',
] as const;

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  COMMANDANT: [
    'users:manage',
    'personnel:assign',
    'schedules:manage',
    'duty_logs:verify',
    'duty_logs:batch_approve',
    'evaluations:submit',
    'evaluations:view_confidential',
    'reports:generate',
  ],
  INSTRUCTOR: [
    'duty_logs:verify',
    'duty_logs:batch_approve',
    'evaluations:submit',
    'evaluations:view_confidential',
    'reports:generate',
  ],
  ADMIN_S1: [
    'users:manage',
    'personnel:assign',
    'schedules:manage',
    'attendance:correct',
    'reports:generate',
  ],
  SUPERVISOR: [
    'schedules:manage',
    'duty_logs:verify',
    'duty_logs:batch_approve',
    'evaluations:submit',
    'reports:generate',
  ],
  STUDENT_OP: [
    'schedules:view_own',
    'attendance:record_own',
    'evaluations:view_own_final',
    'reports:generate',
  ],
  SYSTEM_ADMIN: [
    'users:technical',
    'backups:manage',
    'reports:generate',
  ],
};

async function main() {
  // 1. Campuses
  const campusesData = [
    { campusCode: 'MAIN', campusName: 'MinSU Main Campus (Victoria)', address: 'Alcate, Victoria, Oriental Mindoro' },
    { campusCode: 'CALAPAN', campusName: 'MinSU Calapan City Campus', address: 'Masipit, Calapan City, Oriental Mindoro' },
    { campusCode: 'BONGABONG', campusName: 'MinSU Bongabong Campus', address: 'Labasan, Bongabong, Oriental Mindoro' },
  ];

  const campuses: Record<string, number> = {};
  for (const c of campusesData) {
    const record = await prisma.campus.upsert({
      where: { campusCode: c.campusCode },
      update: { campusName: c.campusName, address: c.address },
      create: c,
    });
    campuses[c.campusCode] = record.id;
  }

  // 2. Permissions & Roles
  const permIds: Record<string, number> = {};
  for (const permissionName of PERMISSIONS) {
    const p = await prisma.permission.upsert({
      where: { permissionName },
      update: {},
      create: { permissionName, description: permissionName },
    });
    permIds[permissionName] = p.id;
  }

  const roleIds: Record<string, number> = {};
  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { roleName: r.roleName },
      update: { description: r.description },
      create: r,
    });
    roleIds[r.roleName] = role.id;

    for (const permName of ROLE_PERMISSION_MAP[r.roleName] ?? []) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permIds[permName] } },
        update: {},
        create: { roleId: role.id, permissionId: permIds[permName] },
      });
    }
  }

  // 3. Offices (Main Campus)
  const officesData = [
    { officeCode: 'CMD', officeName: 'Office of the Commandant', description: 'Command and overall supervision' },
    { officeCode: 'S1', officeName: 'S1 – Administration and Personnel', description: 'Personnel records and attendance' },
    { officeCode: 'S2', officeName: 'S2 – Intelligence and Security', description: 'Security and intelligence' },
    { officeCode: 'S3', officeName: 'S3 – Operations and Training', description: 'Training schedules and operations' },
    { officeCode: 'S4', officeName: 'S4 – Logistics and Supply', description: 'Inventory and equipment accountability' },
    { officeCode: 'S7', officeName: 'S7 – Civil-Military Operations', description: 'Outreach and civic affairs' },
  ];

  const mainOffices: Record<string, number> = {};
  for (const o of officesData) {
    const office = await prisma.office.upsert({
      where: { campusId_officeCode: { campusId: campuses.MAIN, officeCode: o.officeCode } },
      update: { officeName: o.officeName, description: o.description },
      create: { ...o, campusId: campuses.MAIN },
    });
    mainOffices[o.officeCode] = office.id;
  }

  // 4. Demo Users (Password: Password123!)
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const demoUsers = [
    {
      email: 'commandant@minsu.edu.ph',
      fullName: 'MAJ Juan Dela Cruz, PA',
      cadetRank: 'MAJ',
      designatedPosition: 'ROTC Commandant',
      role: 'COMMANDANT',
      campusId: campuses.MAIN,
    },
    {
      email: 's1.admin@minsu.edu.ph',
      fullName: 'C/CPT Maria Santos',
      cadetRank: 'C/CPT',
      designatedPosition: 'S1 Admin Officer',
      studentId: '2023-00101',
      serialNumber: 'ROTC-2023-0101',
      courseYearSection: 'BSIT 4A',
      role: 'ADMIN_S1',
      campusId: campuses.MAIN,
    },
    {
      email: 'instructor@minsu.edu.ph',
      fullName: 'TSg Roberto Reyes, PA',
      cadetRank: 'TSg',
      designatedPosition: 'Tactical Instructor',
      role: 'INSTRUCTOR',
      campusId: campuses.MAIN,
    },
    {
      email: 'supervisor.s1@minsu.edu.ph',
      fullName: 'C/1LT Ana Mendoza',
      cadetRank: 'C/1LT',
      designatedPosition: 'S1 Office Supervisor',
      studentId: '2023-00105',
      serialNumber: 'ROTC-2023-0105',
      courseYearSection: 'BSBA 3B',
      role: 'SUPERVISOR',
      campusId: campuses.MAIN,
    },
    {
      email: 'cadet.op@minsu.edu.ph',
      fullName: 'C/SGT Carlo Villanueva',
      cadetRank: 'C/SGT',
      designatedPosition: 'S1 Clerk',
      studentId: '2024-00214',
      serialNumber: 'ROTC-2024-0214',
      courseYearSection: 'BSIT 2A',
      role: 'STUDENT_OP',
      campusId: campuses.MAIN,
    },
    {
      email: 'sysadmin@minsu.edu.ph',
      fullName: 'System Administrator',
      designatedPosition: 'Technical Administrator',
      role: 'SYSTEM_ADMIN',
      campusId: campuses.MAIN,
    },
  ];

  const userIds: Record<string, number> = {};
  for (const u of demoUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, cadetRank: u.cadetRank, designatedPosition: u.designatedPosition },
      create: {
        email: u.email,
        fullName: u.fullName,
        cadetRank: u.cadetRank,
        designatedPosition: u.designatedPosition,
        studentId: u.studentId,
        serialNumber: u.serialNumber,
        courseYearSection: u.courseYearSection,
        passwordHash,
        campusId: u.campusId,
      },
    });
    userIds[u.role] = user.id;

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: roleIds[u.role] } },
      update: {},
      create: { userId: user.id, roleId: roleIds[u.role] },
    });
  }

  // 5. Sample Office Assignment & Academic Period
  const existingAssignment = await prisma.officeAssignment.findFirst({
    where: { userId: userIds.STUDENT_OP, officeId: mainOffices.S1, assignmentStatus: 'ACTIVE' },
  });
  if (!existingAssignment) {
    await prisma.officeAssignment.create({
      data: {
        userId: userIds.STUDENT_OP,
        officeId: mainOffices.S1,
        supervisorId: userIds.SUPERVISOR,
        startDate: new Date('2026-08-15T00:00:00Z'),
        assignmentStatus: 'ACTIVE',
      },
    });
  }

  const existingPeriod = await prisma.academicPeriod.findFirst({
    where: { academicYear: '2026-2027', semester: '1st Semester', periodName: 'Midterm' },
  });
  if (!existingPeriod) {
    await prisma.academicPeriod.create({
      data: {
        academicYear: '2026-2027',
        semester: '1st Semester',
        periodName: 'Midterm',
        requiredHours: 72,
        startDate: new Date('2026-08-15T00:00:00Z'),
        endDate: new Date('2026-12-18T00:00:00Z'),
        periodStatus: 'ACTIVE',
      },
    });
  }

  // 6. Default Office Task Presets
  const presetsCount = await prisma.taskPreset.count();
  if (presetsCount === 0) {
    await prisma.taskPreset.createMany({
      data: [
        { officeId: mainOffices.S1, taskName: 'Encode Attendance & Personnel Records', taskDescription: 'Encode cadet attendance and organize S1 personnel files' },
        { officeId: mainOffices.S3, taskName: 'Prepare Training Schedules', taskDescription: 'Draft weekly ROTC training and formation schedules' },
        { officeId: mainOffices.S4, taskName: 'Record Inventory Information', taskDescription: 'Update equipment accountability and supply inventory logs' },
        { officeId: mainOffices.S7, taskName: 'Organize Outreach Documents', taskDescription: 'Prepare civil-military operations and outreach documentation' },
      ],
    });
  }

  // 7. Standardized Confidential Evaluation Criteria (100% total weight)
  const criteriaData = [
    { criteriaName: 'Punctuality and Attendance', weightPercentage: 20, description: 'Consistency in reporting on time and completing shifts' },
    { criteriaName: 'Task Execution and Initiative', weightPercentage: 25, description: 'Accuracy, timeliness, and proactiveness in office duties' },
    { criteriaName: 'Military Bearing and Discipline', weightPercentage: 20, description: 'Adherence to ROTC decorum, uniform, and chain of command' },
    { criteriaName: 'Communication and Teamwork', weightPercentage: 15, description: 'Coordination with officers, supervisors, and fellow cadets' },
    { criteriaName: 'Confidentiality and Integrity', weightPercentage: 20, description: 'Handling of sensitive office and cadet records under RA 10173' },
  ];
  for (const cr of criteriaData) {
    await prisma.evaluationCriteria.upsert({
      where: { criteriaName: cr.criteriaName },
      update: { weightPercentage: cr.weightPercentage, description: cr.description },
      create: cr,
    });
  }

  console.log('Seed completed: campuses, roles, permissions, offices, demo users, assignment, and academic period.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
