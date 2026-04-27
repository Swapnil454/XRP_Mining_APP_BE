# Deployment Notes

## Mining Reward Index Migration

Run this migration during deployment before (or alongside) app rollout:

```bash
npm run migrate:reward-active-mining-index
```

This replaces the legacy unique partial index on `rewards.email` (`isActive: true`) with the new unique partial index for active mining sessions only (`isActive: true, status: "mining"`).
