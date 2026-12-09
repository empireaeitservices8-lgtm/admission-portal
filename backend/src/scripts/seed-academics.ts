import "dotenv/config";
import { QuotaType } from "@prisma/client";
import { connectDatabase, disconnectDatabase, prisma } from "../config/database";
import { logger } from "../utils/logger";

const DEPARTMENT_TEMPLATES = [
  { name: "Computer Science & Engineering", code: "CSE" },
  { name: "Electronics & Communication Engineering", code: "ECE" },
  { name: "Mechanical Engineering", code: "MECH" },
  { name: "Business Administration", code: "MBA" },
];

const COURSE_TEMPLATES = [
  {
    deptCode: "CSE",
    name: "B.Tech Computer Science & Engineering",
    code: "BT-CSE",
    degreeType: "Undergraduate",
    durationYears: 4,
    intakeCapacity: 180,
    tuitionFee: 185000,
    bookingFee: 25000,
  },
  {
    deptCode: "CSE",
    name: "B.Tech Artificial Intelligence & Machine Learning",
    code: "BT-AIML",
    degreeType: "Undergraduate",
    durationYears: 4,
    intakeCapacity: 120,
    tuitionFee: 195000,
    bookingFee: 25000,
  },
  {
    deptCode: "ECE",
    name: "B.Tech Electronics & Communication",
    code: "BT-ECE",
    degreeType: "Undergraduate",
    durationYears: 4,
    intakeCapacity: 120,
    tuitionFee: 160000,
    bookingFee: 20000,
  },
  {
    deptCode: "MECH",
    name: "B.Tech Mechanical & Robotics",
    code: "BT-MECH",
    degreeType: "Undergraduate",
    durationYears: 4,
    intakeCapacity: 90,
    tuitionFee: 145000,
    bookingFee: 15000,
  },
  {
    deptCode: "MBA",
    name: "MBA Finance & Business Analytics",
    code: "MBA-FA",
    degreeType: "Postgraduate",
    durationYears: 2,
    intakeCapacity: 120,
    tuitionFee: 240000,
    bookingFee: 35000,
  },
];

async function seedAcademics() {
  await connectDatabase();

  let colleges = await prisma.college.findMany({
    take: 5,
    orderBy: { createdAt: "asc" },
  });

  if (colleges.length === 0) {
    await prisma.college.createMany({
      data: [
        {
          name: "National Institute of Engineering & Technology",
          code: "NIET-BLR-001",
          city: "Bengaluru",
          state: "Karnataka",
          country: "India",
          accreditation: "NAAC A+",
          website: "https://niet-blr.edu.in",
          isActive: true,
        },
        {
          name: "Apex Institute of Management & Sciences",
          code: "AIMS-PUN-002",
          city: "Pune",
          state: "Maharashtra",
          country: "India",
          accreditation: "NAAC A",
          website: "https://aims-pun.edu.in",
          isActive: true,
        },
      ],
      skipDuplicates: true,
    });
    colleges = await prisma.college.findMany({ take: 5, orderBy: { createdAt: "asc" } });
  }

  const deptRows = colleges.flatMap((college) =>
    DEPARTMENT_TEMPLATES.map((d) => ({
      collegeId: college.id,
      name: d.name,
      code: d.code,
    }))
  );
  await prisma.department.createMany({ data: deptRows, skipDuplicates: true });

  const allDepts = await prisma.department.findMany({
    where: { collegeId: { in: colleges.map((c) => c.id) } },
  });
  const deptMap = new Map(allDepts.map((d) => [`${d.collegeId}:${d.code}`, d.id]));

  const courseRows = colleges.flatMap((college) =>
    COURSE_TEMPLATES.map((c) => ({
      collegeId: college.id,
      departmentId: deptMap.get(`${college.id}:${c.deptCode}`) ?? null,
      name: c.name,
      code: c.code,
      degreeType: c.degreeType,
      durationYears: c.durationYears,
      intakeCapacity: c.intakeCapacity,
      tuitionFee: c.tuitionFee,
      bookingFee: c.bookingFee,
      isActive: true,
    }))
  );
  await prisma.course.createMany({ data: courseRows, skipDuplicates: true });

  const allCourses = await prisma.course.findMany({
    where: { collegeId: { in: colleges.map((c) => c.id) } },
  });

  const quotaRows = allCourses.flatMap((course) => {
    const specs: Array<{
      quotaType: QuotaType;
      totalSeats: number;
      bookedSeats: number;
      heldSeats: number;
    }> = [
      {
        quotaType: QuotaType.GENERAL,
        totalSeats: Math.round(course.intakeCapacity * 0.5),
        bookedSeats: Math.round(course.intakeCapacity * 0.32),
        heldSeats: 4,
      },
      {
        quotaType: QuotaType.CONSULTANCY,
        totalSeats: Math.round(course.intakeCapacity * 0.25),
        bookedSeats: Math.round(course.intakeCapacity * 0.14),
        heldSeats: 3,
      },
      {
        quotaType: QuotaType.MANAGEMENT,
        totalSeats: Math.round(course.intakeCapacity * 0.15),
        bookedSeats: Math.round(course.intakeCapacity * 0.08),
        heldSeats: 2,
      },
      {
        quotaType: QuotaType.NRI,
        totalSeats: Math.round(course.intakeCapacity * 0.1),
        bookedSeats: Math.round(course.intakeCapacity * 0.03),
        heldSeats: 1,
      },
    ];

    return specs.map((spec) => ({
      courseId: course.id,
      academicYear: "2026-27",
      quotaType: spec.quotaType,
      totalSeats: spec.totalSeats,
      availableSeats: Math.max(0, spec.totalSeats - spec.bookedSeats - spec.heldSeats),
      heldSeats: spec.heldSeats,
      bookedSeats: spec.bookedSeats,
    }));
  });

  await prisma.seatQuota.createMany({ data: quotaRows, skipDuplicates: true });

  logger.info("Seeded academics & seat inventory", {
    collegesProcessed: colleges.length,
    departmentsSeeded: deptRows.length,
    coursesSeeded: courseRows.length,
    quotasSeeded: quotaRows.length,
  });
}

seedAcademics()
  .catch((err) => {
    logger.error("Academics seed failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
