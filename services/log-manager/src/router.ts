import express, { Router, Request, Response, NextFunction } from "express";
import path from "path";

const logManagerRouter = Router();
export const logManagerStatic = express.static(path.join(__dirname, "..", "public"));

export { logManagerRouter };
