import { Router, type IRouter } from "express";
import healthRouter from "./health";
import librarianRouter from "./librarian";
import knowledgeRouter from "./knowledge";
import acquisitionRouter from "./acquisition";

const router: IRouter = Router();

router.use(healthRouter);
router.use(librarianRouter);
router.use(knowledgeRouter);
router.use(acquisitionRouter);

export default router;
