import { z } from 'zod'

export const loginSchema = z.object({
    username: z.string().trim().min(1, 'Username is required'),
    password: z.string().min(1, 'Password is required'),
    rememberMe: z.boolean()
})

export type LoginSchema = z.infer<typeof loginSchema>

export const registerSchema = z.object({
    username: z.string()
        .trim()
        .min(3, 'Username must be at least 3 characters')
        .max(24, 'Username must be at most 24 characters')
        .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers and underscores'),

    email: z.email('Invalid email address'),

    password: z.string()
        .min(8, 'Password must be at least 8 characters')
        .max(128, 'Password is too long'),

    confirmPassword: z.string()
        .min(1, 'Please confirm your password')
}).refine(data => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
})

export type RegisterSchema = z.infer<typeof registerSchema>

export const forgotPasswordSchema = z.object({
    email: z.email('Invalid email address')
})

export type ForgotPasswordSchema = z.infer<typeof forgotPasswordSchema>