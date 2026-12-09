import { Module } from '@nestjs/common';
import { AppModule } from '../app.module.js';
import { PeopleModule } from '../people/people.module.js';
import { SitesModule } from '../sites/sites.module.js';
import { VisitsModule } from '../visits/visits.module.js';
import { SeedService } from './seed.service.js';

@Module({
  imports: [AppModule, SitesModule, PeopleModule, VisitsModule],
  providers: [SeedService],
})
export class SeedModule {}
