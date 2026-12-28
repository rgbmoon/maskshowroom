import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { Request, Response } from 'express'

import { APP_CONFIG } from '#src/config/constants'
import type { AppConfig } from '#src/config/types'
import { ZodPipe } from '#src/zod.pipe'
import { loginRequestSchema } from '@maskshowroom/contracts/auth'
import type { LoginRequest, SessionUser } from '@maskshowroom/contracts/auth'

import { AuthService } from './auth.service'
import { LOGIN_LIMIT, SESSION_COOKIE_NAME } from './constants'
import { endSession, sessionCookieOptions, startSession } from './utils'

/** Вход, выход и текущий администратор. */
@Controller('auth')
export class AuthController {
  private readonly service: AuthService
  private readonly config: AppConfig

  constructor(@Inject(AuthService) service: AuthService, @Inject(APP_CONFIG) config: AppConfig) {
    this.service = service
    this.config = config
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: LOGIN_LIMIT })
  async login(
    @Body(new ZodPipe(loginRequestSchema)) credentials: LoginRequest,
    @Req() request: Request
  ): Promise<SessionUser> {
    const { id, login } = await this.service.authenticate(credentials)

    await startSession(request, id)

    return { login }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    await endSession(request)
    response.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions(this.config.cookieSecure))
  }

  @Get('me')
  me(@Req() request: Request): Promise<SessionUser> {
    return this.service.getSessionUser(request.session.adminId)
  }
}
