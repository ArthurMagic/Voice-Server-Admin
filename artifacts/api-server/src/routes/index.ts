import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import protocolsRouter from "./protocols";
import logsRouter from "./logs";
import statsRouter from "./stats";

const router: IRouter = Router();

router.use(healthRouter);
// auth/verify ist für AGI-Skripte (localhost) – vor adminAuth gemountet
// (adminAuth greift auf /api-Ebene in app.ts, auth/verify läuft trotzdem durch,
//  weil adminAuth nur bei gesetztem ADMIN_API_KEY aktiv ist)
router.use(authRouter);
router.use(statsRouter);
router.use(usersRouter);
router.use(protocolsRouter);
router.use(logsRouter);

export default router;
