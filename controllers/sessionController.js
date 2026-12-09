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
