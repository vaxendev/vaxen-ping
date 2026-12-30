import { z } from 'zod'

export const usernameSchema = z.string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(24, 'Username must be at most 24 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers and underscores')

export const emailSchema = z.email('Invalid email address')
    .max(254, 'Email address is too long')

export const passwordSchema = z.string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long')

const confirmPasswordSchema = z.string()
    .min(1, 'Please confirm your password')

const tokenSchema = z.string().regex(/^[0-9a-f]{64}$/, 'Invalid token')

export const loginSchema = z.object({
    username: z.string().trim().min(1, 'Username is required'),
    password: z.string().min(1, 'Password is required'),
    rememberMe: z.boolean()
})

export type LoginSchema = z.infer<typeof loginSchema>

export const registerSchema = z.object({
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: confirmPasswordSchema
}).refine(data => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
})

export type RegisterSchema = z.infer<typeof registerSchema>

export const forgotPasswordSchema = z.object({
    email: emailSchema
})

export type ForgotPasswordSchema = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z.object({
    token: tokenSchema,
    password: passwordSchema,
    confirmPassword: confirmPasswordSchema
}).refine(data => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
})

export type ResetPasswordSchema = z.infer<typeof resetPasswordSchema>

export const verifyEmailSchema = z.object({
    token: tokenSchema
})
