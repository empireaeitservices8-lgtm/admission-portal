import type { Request, Response } from "express";
import { UserRole } from "@prisma/client";
import * as authService from "../services/auth.service";
import { sendCreated, sendSuccess } from "../utils/apiResponse";

export async function registerStudent(req: Request, res: Response): Promise<void> {
  const result = await authService.registerStudent(req.registrationPhone!, req.body);
  sendCreated(res, result, "Registration completed successfully");
}

export async function registerConsultancy(req: Request, res: Response): Promise<void> {
  const result = await authService.registerConsultancy(req.body);
  sendCreated(res, result, result.message);
}

export async function registerCollege(req: Request, res: Response): Promise<void> {
  const result = await authService.registerCollege(req.body);
  sendCreated(res, result, result.message);
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body);
  sendSuccess(res, result, "Login successful");
}

export async function superAdminLogin(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body, [UserRole.SUPER_ADMIN]);
  sendSuccess(res, result, "Super Admin login successful");
}

export async function collegeAdminLogin(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body, [UserRole.COLLEGE_ADMIN]);
  sendSuccess(res, result, "College Admin login successful");
}

export async function consultancyLogin(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body, [UserRole.CONSULTANCY_ADMIN]);
  sendSuccess(res, result, "Consultancy Admin login successful");
}

export async function staffLogin(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body, [UserRole.CONSULTANCY_STAFF]);
  sendSuccess(res, result, "Consultancy Staff login successful");
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const result = await authService.refreshSession(req.body.refreshToken);
  sendSuccess(res, result, "Token refreshed successfully");
}

export async function logout(req: Request, res: Response): Promise<void> {
  const result = await authService.logout({
    userId: req.user?.id,
    tokenJti: req.user?.tokenJti,
    tokenExp: req.user?.tokenExp,
    refreshToken: req.body?.refreshToken,
  });
  sendSuccess(res, result, "Logged out successfully");
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const result = await authService.forgotPassword(req.body.email);
  sendSuccess(res, result, result.message);
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const result = await authService.resetPassword(req.body);
  sendSuccess(res, result, result.message);
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const result = await authService.changePassword(req.user!.id, req.body);
  sendSuccess(res, result, result.message);
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await authService.getCurrentUser(req.user!.id);
  sendSuccess(res, user, "Current user profile fetched");
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  const user = await authService.updateProfile(req.user!.id, req.body);
  sendSuccess(res, user, "Profile updated successfully");
}

export async function requestStudentOtp(req: Request, res: Response): Promise<void> {
  const result = await authService.requestStudentOtpLogin(req.body);
  sendSuccess(res, result, "OTP sent successfully");
}

export async function verifyStudentOtp(req: Request, res: Response): Promise<void> {
  const result = await authService.verifyStudentOtpLogin(req.body);
  res.status(200).json({
    success: true,
    message: result.message,
    isRegister: result.isRegister,
    data: result.data,
  });
}

