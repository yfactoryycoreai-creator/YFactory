import { Router, type IRouter } from "express";
import healthRouter from "./health";
import imagesRouter from "./images";
import vaultRouter from "./vault";
import chatRouter from "./chat";
import chatAttachmentsRouter from "./chatAttachments";
import conversationsRouter from "./conversations";
import providerCenterRouter from "./providerCenter";
import providerDiagnosticsRouter from "./providerDiagnostics";
import ideCodeRouter from "./ideCode";
import agentTasksRouter from "./agentTasks";
import booksRouter from "./books";
import studentsRouter from "./students";
import studentsExtendedRouter from "./studentsExtended";
import skillsRouter from "./skills";
import codeAgentRouter from "./codeAgent";
import mcpRouter from "./mcp";

const router: IRouter = Router();

router.use(healthRouter);
router.use(imagesRouter);
router.use(vaultRouter);
router.use(chatRouter);
router.use(chatAttachmentsRouter);
router.use(conversationsRouter);
router.use(providerCenterRouter);
router.use(providerDiagnosticsRouter);
router.use(ideCodeRouter);
router.use(agentTasksRouter);
router.use(booksRouter);
router.use(studentsRouter);
router.use(studentsExtendedRouter);
router.use(skillsRouter);
router.use(codeAgentRouter);
router.use(mcpRouter);

export default router;