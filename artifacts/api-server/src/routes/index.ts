import { Router, type IRouter } from "express";
import healthRouter from "./health";
import hotelGuestRouter from "./hotelGuest";
import hotelAdminRouter from "./hotelAdmin";
import storageRouter from "./storage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(hotelGuestRouter);
router.use(hotelAdminRouter);
router.use(storageRouter);

export default router;
