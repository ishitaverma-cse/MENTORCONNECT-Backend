import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { supabase } from './config/supabase.js'
import sessionRoutes from './routes/sessionRoutes.js'
import { createClient } from '@supabase/supabase-js'

dotenv.config()

const app = express()
const httpServer = createServer(app)

const PORT = process.env.PORT || 5000

// Middleware
app.use(cors({
    origin: process.env.FRONTEND_URL,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
}))

app.use(express.json())

// Session Management Routes
app.use('/api/sessions', sessionRoutes)

// Socket.IO
const io = new Server(httpServer, {
    cors: {
        origin: process.env.FRONTEND_URL,
        methods: ['GET', 'POST'],
        credentials: true,
    },
})

// Socket.IO JWT Authentication
io.use(async (socket, next) => {
    try {
        const accessToken = socket.handshake.auth?.accessToken

        if (!accessToken) {
            return next(new Error('Authentication required.'))
        }

        const { data: { user }, error } = await supabase.auth.getUser(accessToken)

        if (error || !user) {
            console.error('Socket token verification error:', {
                message: error?.message,
                status: error?.status,
                code: error?.code,
            })

            return next(new Error('Invalid or expired authentication token.'))
        }

        socket.user = user

        socket.supabase = createClient(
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

        next()
    } catch (error) {
        console.error('Socket authentication failed:', error.message)
        next(new Error('Socket authentication failed.'))
    }
})

// Authenticated Socket Connections
io.on('connection', (socket) => {

    // Validate access to an active video call session
    const validateCallSession = async () => {
        const sessionId = socket.workspaceSessionId

        if (!sessionId) {
            return {
                success: false,
                message: 'Join a workspace before starting a video call.',
            }
        }

        const { data: session, error } = await socket.supabase
            .from('sessions')
            .select('id, mentor_id, student_id, status')
            .eq('id', sessionId)
            .single()

        if (
            error ||
            !session ||
            session.status !== 'active' ||
            (
                session.mentor_id !== socket.user.id &&
                session.student_id !== socket.user.id
            )
        ) {
            return {
                success: false,
                message: 'Video call access is unavailable.',
            }
        }

        const recipientId =
            session.mentor_id === socket.user.id
                ? session.student_id
                : session.mentor_id

        return {
            success: true,
            sessionId,
            recipientId,
            isMentor: session.mentor_id === socket.user.id,
        }
    }

    console.log(`Authenticated socket connected: ${socket.user.id}`)

    // Join an authorized collaborative workspace
    socket.on('workspace:join', async ({ sessionId }, callback) => {
        try {
            if (
                !sessionId ||
                typeof sessionId !== 'string' ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)
            ) {
                return callback?.({
                    success: false,
                    message: 'A valid session ID is required.',
                })
            }

            const { data: session, error } = await socket.supabase
                .from('sessions')
                .select('id, mentor_id, student_id, status')
                .eq('id', sessionId)
                .single()

            if (error || !session) {
                return callback?.({
                    success: false,
                    message: 'Session not found or access denied.',
                })
            }

            const isParticipant =
                session.mentor_id === socket.user.id ||
                session.student_id === socket.user.id

            if (!isParticipant) {
                return callback?.({
                    success: false,
                    message: 'You are not a participant in this session.',
                })
            }

            if (session.status !== 'active') {
                return callback?.({
                    success: false,
                    message: 'The workspace is available only during active sessions.',
                })
            }

            // Load the saved workspace state
            let { data: workspace, error: workspaceError } =
                await socket.supabase
                    .from('workspace_state')
                    .select('code, language')
                    .eq('session_id', sessionId)
                    .maybeSingle()

            if (workspaceError) {
                console.error('Workspace loading failed:', workspaceError.message)

                return callback?.({
                    success: false,
                    message: 'Unable to load saved workspace.',
                })
            }

            // Create initial state if this workspace has never been saved
            if (!workspace) {
                const { data: newWorkspace, error: insertError } =
                    await socket.supabase
                        .from('workspace_state')
                        .insert({ session_id: sessionId })
                        .select('code, language')
                        .single()

                if (insertError) {
                    // Another participant may have created it simultaneously
                    if (insertError.code === '23505') {
                        const { data: existingWorkspace, error: fetchError } =
                            await socket.supabase
                                .from('workspace_state')
                                .select('code, language')
                                .eq('session_id', sessionId)
                                .single()

                        if (fetchError || !existingWorkspace) {
                            return callback?.({
                                success: false,
                                message: 'Unable to load workspace state.',
                            })
                        }

                        workspace = existingWorkspace
                    } else {
                        console.error('Workspace initialization failed:', insertError.message)

                        return callback?.({
                            success: false,
                            message: 'Unable to initialize workspace.',
                        })
                    }
                } else {
                    workspace = newWorkspace
                }
            }

            // Load the latest 100 chat messages for this session
            const { data: messages, error: messagesError } =
                await socket.supabase
                    .from('messages')
                    .select('id, session_id, sender_id, content, message_type, created_at')
                    .eq('session_id', sessionId)
                    .order('created_at', { ascending: false })
                    .limit(100)

            if (messagesError) {
                console.error('Chat history loading failed:', messagesError.message)

                return callback?.({
                    success: false,
                    message: 'Unable to load chat history.',
                })
            }

            // Leave any previously joined workspace
            if (socket.workspaceSessionId) {
                socket.leave(`workspace:${socket.workspaceSessionId}`)
            }

            const room = `workspace:${session.id}`

            await socket.join(room)
            socket.workspaceSessionId = session.id

            // Send saved code and language to this participant
            socket.emit('workspace:state', {
                code: workspace.code,
                language: workspace.language,
            })

            // Send chat history in chronological order
            socket.emit('chat:history', {
                messages: messages.reverse(),
            })

            return callback?.({
                success: true,
                message: 'Joined workspace successfully.',
                sessionId: session.id,
            })

        } catch (error) {
            console.error('Workspace joining error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to join workspace.',
            })
        }
    })

    // Send a video call invitation to the other session participant
    socket.on('call:request', async (callback) => {
        try {
            const access = await validateCallSession()

            if (!access.success) {
                return callback?.(access)
            }

            socket.to(`workspace:${access.sessionId}`).emit(
                'call:request',
                {
                    senderId: socket.user.id,
                    recipientId: access.recipientId,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('Call request error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to send video call request.',
            })
        }
    })

    // Accept an incoming video call invitation
    socket.on('call:accept', async (callback) => {
        try {
            const access = await validateCallSession()

            if (!access.success) {
                return callback?.(access)
            }

            socket.to(`workspace:${access.sessionId}`).emit(
                'call:accept',
                {
                    senderId: socket.user.id,
                    recipientId: access.recipientId,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('Call acceptance error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to accept video call.',
            })
        }
    })

    // Decline an incoming video call invitation
    socket.on('call:decline', async (callback) => {
        try {
            const access = await validateCallSession()

            if (!access.success) {
                return callback?.(access)
            }

            socket.to(`workspace:${access.sessionId}`).emit(
                'call:decline',
                {
                    senderId: socket.user.id,
                    recipientId: access.recipientId,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('Call decline error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to decline video call.',
            })
        }
    })

    // End the video call for both participants (Mentor only)
    socket.on('call:end', async (callback) => {
        try {
            const validation = await validateCallSession()

            if (!validation.success) {
                return callback?.(validation)
            }

            if (!validation.isMentor) {
                return callback?.({
                    success: false,
                    message: 'Only the mentor can end the video call.',
                })
            }

            const { sessionId, recipientId } = validation

            socket.to(`workspace:${sessionId}`).emit('call:end', {
                senderId: socket.user.id,
                recipientId,
            })

            return callback?.({ success: true })
        } catch (error) {
            console.error('Call end error:', error)

            return callback?.({
                success: false,
                message: 'Unable to end the video call.',
            })
        }
    })

    // Leave the video call (available to both participants)
    socket.on('call:leave', async (callback) => {
        try {
            const validation = await validateCallSession()

            if (!validation.success) {
                return callback?.(validation)
            }

            const { sessionId, recipientId } = validation

            socket.to(`workspace:${sessionId}`).emit('call:leave', {
                senderId: socket.user.id,
                recipientId,
            })

            return callback?.({ success: true })
        } catch (error) {
            console.error('Call leave error:', error)

            return callback?.({
                success: false,
                message: 'Unable to leave the video call.',
            })
        }
    })

    // Send WebRTC offer to the other session participant
    socket.on('call:offer', async ({ offer }, callback) => {
        try {
            const access = await validateCallSession()

            if (!access.success) {
                return callback?.(access)
            }

            if (!offer || offer.type !== 'offer' || !offer.sdp) {
                return callback?.({
                    success: false,
                    message: 'Invalid video call offer.',
                })
            }

            socket.to(`workspace:${access.sessionId}`).emit(
                'call:offer',
                {
                    offer,
                    senderId: socket.user.id,
                    recipientId: access.recipientId,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('WebRTC offer error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to send video call offer.',
            })
        }
    })

    // Send WebRTC answer to the other session participant
    socket.on('call:answer', async ({ answer }, callback) => {
        try {
            const access = await validateCallSession()

            if (!access.success) {
                return callback?.(access)
            }

            if (!answer || answer.type !== 'answer' || !answer.sdp) {
                return callback?.({
                    success: false,
                    message: 'Invalid video call answer.',
                })
            }

            socket.to(`workspace:${access.sessionId}`).emit(
                'call:answer',
                {
                    answer,
                    senderId: socket.user.id,
                    recipientId: access.recipientId,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('WebRTC answer error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to send video call answer.',
            })
        }
    })

    // Exchange WebRTC ICE candidates 
    // ICE candidates help the two browsers discover a network path through which they can communicate.
    socket.on('call:ice-candidate', async ({ candidate }, callback) => {
        try {
            const access = await validateCallSession()

            if (!access.success) {
                return callback?.(access)
            }

            if (
                !candidate ||
                typeof candidate !== 'object' ||
                typeof candidate.candidate !== 'string'
            ) {
                return callback?.({
                    success: false,
                    message: 'Invalid ICE candidate.',
                })
            }

            socket.to(`workspace:${access.sessionId}`).emit(
                'call:ice-candidate',
                {
                    candidate,
                    senderId: socket.user.id,
                    recipientId: access.recipientId,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('ICE candidate error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to exchange ICE candidate.',
            })
        }
    })

    // Send and broadcast chat messages
    socket.on('chat:send', async ({ content }, callback) => {
        try {
            const sessionId = socket.workspaceSessionId

            if (!sessionId) {
                return callback?.({
                    success: false,
                    message: 'Join a workspace before sending messages.',
                })
            }

            // Validate message content
            if (typeof content !== 'string') {
                return callback?.({
                    success: false,
                    message: 'Invalid message content.',
                })
            }

            const trimmedContent = content.trim()

            if (!trimmedContent || trimmedContent.length > 5000) {
                return callback?.({
                    success: false,
                    message: 'Message must contain between 1 and 5000 characters.',
                })
            }

            // Verify that the session is still active
            const { data: session, error: sessionError } =
                await socket.supabase
                    .from('sessions')
                    .select('id, mentor_id, student_id, status')
                    .eq('id', sessionId)
                    .single()

            if (
                sessionError ||
                !session ||
                session.status !== 'active' ||
                (
                    session.mentor_id !== socket.user.id &&
                    session.student_id !== socket.user.id
                )
            ) {
                socket.leave(`workspace:${sessionId}`)
                socket.workspaceSessionId = null

                return callback?.({
                    success: false,
                    message: 'Chat access is no longer available.',
                })
            }

            // Save the message in PostgreSQL
            const { data: message, error: saveError } =
                await socket.supabase
                    .from('messages')
                    .insert({
                        session_id: sessionId,
                        sender_id: socket.user.id,
                        content: trimmedContent,
                        message_type: 'user',
                    })
                    .select('id, session_id, sender_id, content, message_type, created_at')
                    .single()

            if (saveError) {
                console.error('Chat message save failed:', saveError.message)

                return callback?.({
                    success: false,
                    message: 'Unable to send message. Please try again.',
                })
            }

            // Broadcast the saved message to both participants
            io.to(`workspace:${sessionId}`).emit(
                'chat:new-message',
                { message }
            )

            return callback?.({
                success: true,
                message,
            })

        } catch (error) {
            console.error('Chat sending error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to send message.',
            })
        }
    })

    // Receive and broadcast collaborative code changes
    socket.on('workspace:code-change', async ({ code }, callback) => {
        try {
            const sessionId = socket.workspaceSessionId

            if (!sessionId) {
                return callback?.({
                    success: false,
                    message: 'Join a workspace before editing.',
                })
            }

            if (typeof code !== 'string' || code.length > 100000) {
                return callback?.({
                    success: false,
                    message: 'Invalid code content.',
                })
            }

            // Verify that the session is still active
            const { data: session, error: sessionError } =
                await socket.supabase
                    .from('sessions')
                    .select('id, mentor_id, student_id, status')
                    .eq('id', sessionId)
                    .single()

            if (
                sessionError ||
                !session ||
                session.status !== 'active' ||
                (
                    session.mentor_id !== socket.user.id &&
                    session.student_id !== socket.user.id
                )
            ) {
                socket.leave(`workspace:${sessionId}`)
                socket.workspaceSessionId = null

                return callback?.({
                    success: false,
                    message: 'Workspace access is no longer available.',
                })
            }

            // Persist the latest code in PostgreSQL
            const { error: saveError } = await socket.supabase
                .from('workspace_state')
                .update({
                    code,
                    updated_by: socket.user.id,
                    updated_at: new Date().toISOString(),
                })
                .eq('session_id', sessionId)

            if (saveError) {
                console.error('Workspace save failed:', saveError.message)

                return callback?.({
                    success: false,
                    message: 'Unable to save code. Please try again.',
                })
            }

            // Broadcast only after successfully saving
            socket.to(`workspace:${sessionId}`).emit(
                'workspace:code-update',
                {
                    code,
                    userId: socket.user.id,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('Code synchronization error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to synchronize code.',
            })
        }
    })

    // Synchronize programming language selection
    socket.on('workspace:language-change', async ({ language }, callback) => {
        try {
            const allowedLanguages = [
                'javascript',
                'python',
                'java',
                'cpp',
                'c',
                'typescript',
                'html',
                'css',
                'json',
            ]

            const sessionId = socket.workspaceSessionId

            if (!sessionId) {
                return callback?.({
                    success: false,
                    message: 'Join a workspace before changing languages.',
                })
            }

            if (!allowedLanguages.includes(language)) {
                return callback?.({
                    success: false,
                    message: 'Unsupported programming language.',
                })
            }

            // Verify that the session is still active and the user is a participant
            const { data: session, error: sessionError } =
                await socket.supabase
                    .from('sessions')
                    .select('id, mentor_id, student_id, status')
                    .eq('id', sessionId)
                    .single()

            if (
                sessionError ||
                !session ||
                session.status !== 'active' ||
                (
                    session.mentor_id !== socket.user.id &&
                    session.student_id !== socket.user.id
                )
            ) {
                socket.leave(`workspace:${sessionId}`)
                socket.workspaceSessionId = null

                return callback?.({
                    success: false,
                    message: 'Workspace access is no longer available.',
                })
            }

            // Persist the selected programming language
            const { error: saveError } = await socket.supabase
                .from('workspace_state')
                .update({
                    language,
                    updated_by: socket.user.id,
                    updated_at: new Date().toISOString(),
                })
                .eq('session_id', sessionId)

            if (saveError) {
                console.error('Language save failed:', saveError.message)

                return callback?.({
                    success: false,
                    message: 'Unable to save programming language.',
                })
            }

            // Notify the other participant after saving
            socket.to(`workspace:${sessionId}`).emit(
                'workspace:language-update',
                {
                    language,
                    userId: socket.user.id,
                }
            )

            return callback?.({ success: true })

        } catch (error) {
            console.error('Language synchronization error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to synchronize programming language.',
            })
        }
    })

    // Leave the collaborative workspace
    socket.on('workspace:leave', (callback) => {
        try {
            const sessionId = socket.workspaceSessionId

            if (sessionId) {
                socket.leave(`workspace:${sessionId}`)
                socket.workspaceSessionId = null
            }

            return callback?.({
                success: true,
                message: 'Workspace left successfully.',
            })

        } catch (error) {
            console.error('Workspace leaving error:', error.message)

            return callback?.({
                success: false,
                message: 'Unable to leave workspace.',
            })
        }
    })

    socket.on('disconnect', () => {
        console.log(`Socket disconnected: ${socket.user.id}`)
    })
})

// Health check
app.get('/', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'MENTORCONNECT Backend is running!',
    })
})

// Supabase connection test
app.get('/api/test-supabase', async (req, res) => {
    try {
        const { error } = await supabase
            .from('profiles')
            .select('id')
            .limit(1)

        if (error) {
            throw error
        }

        res.status(200).json({
            success: true,
            message: 'Backend connected to Supabase successfully!',
        })
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message,
        })
    }
})

// Server
httpServer.listen(PORT, () => {
    console.log(`MENTORCONNECT server running on port ${PORT}`)
})
