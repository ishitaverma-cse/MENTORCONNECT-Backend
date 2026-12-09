import { createClient } from '@supabase/supabase-js'
import { supabase } from '../config/supabase.js'

export const authenticateUser = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'Authentication required. Please log in.',
            })
        }

        const accessToken = authHeader.split(' ')[1]

        if (!accessToken) {
            return res.status(401).json({
                success: false,
                message: 'Invalid authentication token.',
            })
        }

        // Verify the access token with Supabase Auth
        const { data: { user }, error } =
            await supabase.auth.getUser(accessToken)

        if (error || !user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid or expired authentication token.',
            })
        }

        // Create a user-scoped Supabase client.
        // This ensures database queries respect the user's RLS policies.
        req.supabase = createClient(
            process.env.SUPABASE_URL,
            process.env.SUPABASE_ANON_KEY,
            {
                global: {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                    },
                },
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                    detectSessionInUrl: false,
                },
            }
        )

        req.user = user

        next()
    } catch (error) {
        console.error('Authentication middleware error:', error.message)

        return res.status(500).json({
            success: false,
            message: 'Authentication failed. Please try again.',
        })
    }
}

export const authorizeRole = (...allowedRoles) => {
    return async (req, res, next) => {
        try {
            const { data: profile, error } = await req.supabase
                .from('profiles')
                .select('role')
                .eq('id', req.user.id)
                .single()

            if (error || !profile) {
                return res.status(403).json({
                    success: false,
                    message: 'User profile not found or access denied.',
                })
            }

            if (!allowedRoles.includes(profile.role)) {
                return res.status(403).json({
                    success: false,
                    message: 'You are not authorized to perform this action.',
                })
            }

            req.userRole = profile.role

            next()
        } catch (error) {
            console.error('Role authorization error:', error.message)

            return res.status(500).json({
                success: false,
                message: 'Unable to verify user permissions.',
            })
        }
    }
}


