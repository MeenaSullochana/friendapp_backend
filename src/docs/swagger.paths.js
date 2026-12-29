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
 *
 * /payment/config:
 *   get:
 *     tags: [Payments]
 *     summary: Current payment mode (manual QR or Razorpay gateway)
 *     description: When mode is manual the response includes qrCodeUrl, qrCodeAbsoluteUrl and upiId. When mode is gateway use /payment/create-order.
 *     responses:
 *       200:
 *         description: Payment configuration
 *
 * /payment/history:
 *   get:
 *     tags: [Payments]
 *     summary: Signed-in user's payments
 *     responses:
 *       200:
 *         description: Payments
 *
 * /payment/create-order:
 *   post:
 *     tags: [Payments]
 *     summary: Create a Razorpay order (gateway mode)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               packageId: { type: string }
 *               purpose: { type: string, enum: [subscription, wallet_topup, other] }
 *               amount: { type: number }
 *     responses:
 *       201:
 *         description: Order created
 *
 * /payment/verify:
 *   post:
 *     tags: [Payments]
 *     summary: Verify a Razorpay payment and activate the subscription
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [razorpay_order_id, razorpay_payment_id, razorpay_signature]
 *             properties:
 *               razorpay_order_id: { type: string }
 *               razorpay_payment_id: { type: string }
 *               razorpay_signature: { type: string }
 *     responses:
 *       200:
 *         description: Payment verified and subscription activated
 *
 * /payment/webhook:
 *   post:
 *     tags: [Payments]
 *     summary: Razorpay webhook (payment.captured, order.paid, payment.failed)
 *     security: []
 *     responses:
 *       200:
 *         description: Processed
 *
 * /admin/payments/config:
 *   get:
 *     tags: [Admin]
 *     summary: Get payment settings
 *     responses:
 *       200:
 *         description: Settings
 *   put:
 *     tags: [Admin]
 *     summary: Update payment mode or UPI ID
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               mode: { type: string, enum: [manual, gateway] }
 *               upiId: { type: string }
 *               removeQrCode: { type: boolean }
 *     responses:
 *       200:
 *         description: Saved
 *
 * /admin/payments/qr-code:
 *   post:
 *     tags: [Admin]
 *     summary: Upload manual payment QR code
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               qrCode: { type: string, format: binary }
 *     responses:
 *       200:
 *         description: Uploaded
 *
 * /admin/payments/search-user:
 *   get:
 *     tags: [Admin]
 *     summary: Find users by phone number
 *     parameters:
 *       - in: query
 *         name: mobile
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Users
 *
 * /admin/payments/manual:
 *   post:
 *     tags: [Admin]
 *     summary: Record a manual payment; status paid activates the subscription
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [userId, packageId]
 *             properties:
 *               userId: { type: string }
 *               packageId: { type: string }
 *               status: { type: string, enum: [paid, pending, failed] }
 *               proof: { type: string, format: binary }
 *               transactionId: { type: string }
 *               remark: { type: string }
 *     responses:
 *       201:
 *         description: Recorded
 *
 * /admin/payments/manual/{id}/status:
 *   put:
 *     tags: [Admin]
 *     summary: Mark a pending manual payment paid or failed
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
 *               status: { type: string, enum: [paid, failed] }
 *     responses:
 *       200:
 *         description: Updated
 */
