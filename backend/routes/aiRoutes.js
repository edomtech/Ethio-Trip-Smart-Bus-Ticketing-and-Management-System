const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { askAssistant } = require('../controllers/aiController');
const { optionalProtect } = require('../middleware/auth');

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many queries to Ethio Trip assistant. Please slow down.' },
});

const ensurePassengerOrGuest = (req, res, next) => {
  if (req.user && req.user.role && req.user.role !== 'passenger') {
    return res.status(403).json({
      success: false,
      message: 'Access denied: The Ethio Trip Ask Me Assistant is strictly reserved for passengers.',
    });
  }
  next();
};

router.post('/ask', optionalProtect, ensurePassengerOrGuest, aiLimiter, askAssistant);

module.exports = router;
