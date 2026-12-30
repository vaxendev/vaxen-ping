import { z } from 'zod'
import { emailSchema, passwordSchema, usernameSchema } from './auth.ts'

const currentPasswordSchema = z.string()
    .min(1, 'Current password is required')
    .max(128, 'Password is too long')

export const accountUpdateSchema = z.object({
    username: usernameSchema.optional(),
    email: emailSchema.optional(),
    currentPassword: currentPasswordSchema.optional()
}).refine(data => data.username !== undefined || data.email !== undefined, {
    message: 'Nothing to change'
}).refine(data => data.email === undefined || data.currentPassword !== undefined, {
    message: 'Current password is required',
    path: ['currentPassword']
})

export type AccountUpdateSchema = z.infer<typeof accountUpdateSchema>

export const passwordChangeSchema = z.object({
    currentPassword: currentPasswordSchema,
    password: passwordSchema,
    confirmPassword: z.string()
        .min(1, 'Please confirm your password')
}).refine(data => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
})

export type PasswordChangeSchema = z.infer<typeof passwordChangeSchema>
