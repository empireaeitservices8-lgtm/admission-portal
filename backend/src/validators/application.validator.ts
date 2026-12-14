import { ApplicationStatus } from "@prisma/client";
import { z } from "zod";

export const listApplicationsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(150).optional(),
    status: z.nativeEnum(ApplicationStatus).optional(),
    source: z.enum(["DIRECT", "CONSULTANCY"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

export const applicationDecisionSchema = z.object({
  params: z.object({
    id: z.string().min(1, "Application ID is required"),
  }),
  body: z.object({
    status: z.enum([
      ApplicationStatus.UNDER_REVIEW,
      ApplicationStatus.APPROVED,
      ApplicationStatus.REJECTED,
      ApplicationStatus.ENROLLED,
    ]),
    remarks: z.string().trim().max(500).optional(),
  }),
});

export const assignApplicationCounselorSchema = z.object({
  params: z.object({
    id: z.string().min(1, "Application ID is required"),
  }),
  body: z.object({
    staffUserId: z.string().min(1, "Counselor user ID is required"),
  }),
});

export const addFollowUpNoteSchema = z.object({
  params: z.object({
    id: z.string().min(1, "Application ID is required"),
  }),
  body: z.object({
    note: z.string().trim().min(1, "Follow-up note cannot be empty").max(1000),
  }),
});
