import express, { Router, Request, Response, NextFunction } from "express";
import path from "path";

const secretManagerRouter = Router();
export const secretManagerStatic = express.static(path.join(__dirname, "..", "public"));

export { secretManagerRouter };
