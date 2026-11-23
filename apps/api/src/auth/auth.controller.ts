import { Body, Controller, Post, UseGuards } from '@nestjs/common';

import { AuthService } from './auth.service';
import { CreateAdminDto } from './dto/create-admin.dto';
import { LoginAuthDto } from './dto/login-auth.dto';
import { RegisterSellerDto } from './dto/register-seller.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { SuperAdminGuard } from './guards/super-admin.guard';
import { ApiBearerAuth } from '@nestjs/swagger';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  login(@Body() data: LoginAuthDto) {
    return this.authService.login(data);
  }

  @Post('register')
  registerSeller(@Body() data: RegisterSellerDto) {
    return this.authService.registerSeller(data);
  }

  @Post('admin/users')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @ApiBearerAuth()
  createAdmin(@Body() data: CreateAdminDto) {
    return this.authService.createAdmin(data);
  }
}
