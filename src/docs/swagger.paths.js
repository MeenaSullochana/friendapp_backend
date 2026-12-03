/**
 * @swagger
 * /auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Register a new user
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [fullName, password]
 *             properties:
 *               fullName: { type: string }
 *               email: { type: string }
 *               mobile: { type: string }
 *               password: { type: string }
 *     responses:
 *       201:
 *         description: Registered
 *
 * /auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Login
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email: { type: string }
 *               mobile: { type: string }
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: Logged in
 *
 * /agora/call/initiate:
 *   post:
 *     tags: [Agora]
 *     summary: Initiate audio/video call
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [receiverId, callType]
 *             properties:
 *               receiverId: { type: string }
 *               callType: { type: string, enum: [AUDIO, VIDEO] }
 *     responses:
 *       201:
 *         description: Call initiated
 *
 * /admin/dashboard:
 *   get:
 *     tags: [Admin]
 *     summary: Dashboard analytics
 *     responses:
 *       200:
 *         description: Stats
 *
 * /admin/users/{id}/permissions:
 *   get:
 *     tags: [Admin]
 *     summary: Get user permission overrides
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Permissions
 *   put:
 *     tags: [Admin]
 *     summary: Update user permission overrides
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               permissionOverrideEnabled: { type: boolean }
 *               chatEnabled: { type: boolean }
 *               audioCallEnabled: { type: boolean }
 *               videoCallEnabled: { type: boolean }
 *               interestEnabled: { type: boolean }
 *               customAudioDurationLimit: { type: number }
 *               customVideoDurationLimit: { type: number }
 *               customDailyCallLimit: { type: number }
 *               customMonthlyCallLimit: { type: number }
 *               adminRemarks: { type: string }
 *     responses:
 *       200:
 *         description: Updated
 */
