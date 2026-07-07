import { Router, type IRouter } from "express";
import healthRouter from "./health";
import usersRouter from "./users";
import protocolsRouter from "./protocols";
import logsRouter from "./logs";
import statsRouter from "./stats";

const router: IRouter = Router();

router.use(healthRouter);
router.use(statsRouter);
router.use(usersRouter);
router.use(protocolsRouter);
router.use(logsRouter);

export default router;
