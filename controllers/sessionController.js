import { randomBytes } from 'crypto'

export const createSession = async (req, res) => {
    try {
        const {
            title,
            description,
            scheduledAt,
            durationMinutes,
        } = req.body

        // Validate title
        if (!title || typeof title !== 'string' || !title.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Session title is required.',
            })
        }

        if (title.trim().length > 100) {
            return res.status(400).json({
                success: false,
                message: 'Session title cannot exceed 100 characters.',
            })
        }

        // Validate description
        if (
            description !== undefined &&
            description !== null &&
            typeof description !== 'string'
        ) {
            return res.status(400).json({
                success: false,
                message: 'Invalid session description.',
            })
        }

        // Validate duration
        const duration = durationMinutes ?? 60

        if (
            !Number.isInteger(duration) ||
            duration < 1 ||
            duration > 480
        ) {
            return res.status(400).json({
                success: false,
                message: 'Session duration must be between 1 and 480 minutes.',
            })
        }

        // Validate scheduled date
        let scheduledDate = null

        if (scheduledAt !== undefined && scheduledAt !== null && scheduledAt !== '') {
            scheduledDate = new Date(scheduledAt)

            if (Number.isNaN(scheduledDate.getTime())) {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid session date and time.',
                })
            }

            if (scheduledDate.getTime() <= Date.now()) {
                return res.status(400).json({
                    success: false,
                    message: 'Session must be scheduled for a future date and time.',
                })
            }
        }

        // Generate a unique session code
        const sessionCode = randomBytes(6).toString('hex').toUpperCase()

        const { data: session, error } = await req.supabase
            .from('sessions')
            .insert({
                session_code: sessionCode,
                mentor_id: req.user.id,
                title: title.trim(),
                description: description?.trim() || null,
                scheduled_at: scheduledDate?.toISOString() ?? null,
                duration_minutes: duration,
            })
            .select()
            .single()

        if (error) {
            console.error('Session creation failed:', error.message)

            return res.status(500).json({
                success: false,
                message: 'Unable to create session. Please try again.',
            })
        }

        return res.status(201).json({
            success: true,
            message: 'Session created successfully.',
            session,
        })
    } catch (error) {
        console.error('Create session error:', error.message)

        return res.status(500).json({
            success: false,
            message: 'An unexpected error occurred while creating the session.',
        })
    }
}

export const joinSession = async (req, res) => {
    try {
        const { sessionCode } = req.body

        // Validate session code
        if (
            !sessionCode ||
            typeof sessionCode !== 'string' ||
            !sessionCode.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: 'Session code is required.',
            })
        }

        const normalizedCode = sessionCode.trim().toUpperCase()

        if (!/^[A-F0-9]{12}$/.test(normalizedCode)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid session code format.',
            })
        }

        // Execute the secure database function
        const { data, error } = await req.supabase.rpc(
            'join_session',
            {
                p_session_code: normalizedCode,
            }
        )

        if (error) {
            console.error('Session joining failed:', error.message)

            if (error.code === 'P0001') {
                const message = error.message

                return res.status(400).json({
                    success: false,
                    message,
                })
            }

            return res.status(500).json({
                success: false,
                message: 'Unable to join session. Please try again.',
            })
        }

        const session = data?.[0]

        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Session could not be found.',
            })
        }

        return res.status(200).json({
            success: true,
            message: 'You have joined the session successfully.',
            session,
        })

    } catch (error) {
        console.error('Join session error:', error.message)

        return res.status(500).json({
            success: false,
            message: 'An unexpected error occurred while joining the session.',
        })
    }
}

export const startSession = async (req, res) => {
    try {
        const { sessionId } = req.body

        // Validate session ID
        if (
            !sessionId ||
            typeof sessionId !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid session ID is required.',
            })
        }

        // Execute the secure database function
        const { data, error } = await req.supabase.rpc(
            'start_session',
            {
                p_session_id: sessionId,
            }
        )

        if (error) {
            console.error('Session starting failed:', error.message)

            if (error.code === 'P0001') {
                return res.status(400).json({
                    success: false,
                    message: error.message,
                })
            }

            return res.status(500).json({
                success: false,
                message: 'Unable to start session. Please try again.',
            })
        }

        const session = data?.[0]

        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Session could not be found.',
            })
        }

        return res.status(200).json({
            success: true,
            message: 'Session started successfully.',
            session,
        })

    } catch (error) {
        console.error('Start session error:', error.message)

        return res.status(500).json({
            success: false,
            message: 'An unexpected error occurred while starting the session.',
        })
    }
}

export const endSession = async (req, res) => {
    try {
        const { sessionId } = req.body

        // Validate session ID
        if (
            !sessionId ||
            typeof sessionId !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid session ID is required.',
            })
        }

        // Execute the secure database function
        const { data, error } = await req.supabase.rpc(
            'end_session',
            {
                p_session_id: sessionId,
            }
        )

        if (error) {
            console.error('Session ending failed:', error.message)

            if (error.code === 'P0001') {
                return res.status(400).json({
                    success: false,
                    message: error.message,
                })
            }

            return res.status(500).json({
                success: false,
                message: 'Unable to end session. Please try again.',
            })
        }

        const session = data?.[0]

        if (!session) {
            return res.status(404).json({
                success: false,
                message: 'Session could not be found.',
            })
        }

        return res.status(200).json({
            success: true,
            message: 'Session ended successfully.',
            session,
        })

    } catch (error) {
        console.error('End session error:', error.message)

        return res.status(500).json({
            success: false,
            message: 'An unexpected error occurred while ending the session.',
        })
    }
}

export const getMySessions = async (req, res) => {
    try {
        // Determine which sessions belong to the logged-in user
        const userColumn =
            req.userRole === 'mentor' ? 'mentor_id' : 'student_id'

        const { data: sessions, error } = await req.supabase
            .from('sessions')
            .select('*')
            .eq(userColumn, req.user.id)
            .order('created_at', { ascending: false })

        if (error) {
            console.error('Fetching sessions failed:', error.message)

            return res.status(500).json({
                success: false,
                message: 'Unable to fetch sessions. Please try again.',
            })
        }

        return res.status(200).json({
            success: true,
            sessions,
        })

    } catch (error) {
        console.error('Get sessions error:', error.message)

        return res.status(500).json({
            success: false,
            message: 'An unexpected error occurred while fetching sessions.',
        })
    }
}





