import { z } from 'zod';

export const RegisterBody = z.object({
  email: z.email().max(254),
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(1).max(80),
});
export type RegisterBody = z.infer<typeof RegisterBody>;

export const LoginBody = z.object({
  email: z.email(),
  password: z.string().min(1).max(128),
});
export type LoginBody = z.infer<typeof LoginBody>;
