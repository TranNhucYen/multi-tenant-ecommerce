import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { LinksModule } from './links/links.module';

import { AppService } from './app.service';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { StoresModule } from './stores/stores.module';
import { CatalogModule } from './catalog/catalog.module';

@Module({
  imports: [
    LinksModule,
    AuthModule,
    StoresModule,
    CatalogModule,
    ConfigModule.forRoot({ isGlobal: true })
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule { }
