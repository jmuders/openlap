import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';

import { PopoverController } from '@ionic/angular';

import { Observable, Subscription, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

import { AppSettings, Driver, Options, VehicleTuning, vehicleTuning } from '../app-settings';
import { AppService, ControlUnitService, LoggingService } from '../services';

import { TuningMenu } from './tuning.menu';

// TODO: store with CU or settings?
function createModels() {
  return [0, 1, 2, 3, 4, 5].map(id => ({
    id: id,
    speed: null,
    brake: null,
    fuel: null
  }));
}

@Component({
    templateUrl: 'tuning.page.html',
    standalone: false
})
export class TuningPage implements OnDestroy, OnInit {

  connected: Observable<boolean>;

  drivers: Observable<Driver[]>;

  options: Observable<Options>;

  orientation: Observable<string>;

  models: VehicleTuning[] = createModels();
  private currentOptions: Options;
  private saveQueue: Promise<void> = Promise.resolve();
  saveFailed = false;
  ready = false;

  locked = false;

  type = 'speed';

  readonly placeholder = 'Driver {{number}}';

  readonly fromCU = {
    'speed': [0, 1, 2, 3, 5, 6, 7, 9, 11, 13, 15],
    'brake': [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    'fuel':  [0, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  };

  readonly toCU = {
    'speed': [1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10],
    'brake': [1, 1, 1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    'fuel':  [1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10]
  }

  private subscription: Subscription;

  constructor(private logger: LoggingService, private cu: ControlUnitService, private popover: PopoverController,
    private ref: ChangeDetectorRef, app: AppService, private settings: AppSettings
  ) {
    this.connected = cu.pipe(
      switchMap(cu => cu ? cu.getState() : of('disconnected')),
      map(state => state == 'connected')
    );
    this.drivers = settings.getDrivers();
    this.options = settings.getOptions();
    this.orientation = app.orientation;
  }

  ngOnInit() {
    this.subscription = new Subscription();
    this.subscription.add(this.settings.getOptions().subscribe(options => {
      this.currentOptions = options;
      if (!this.ready) {
        this.models = vehicleTuning(options);
        this.ready = true;
      }
    }));

  }

  ngOnDestroy() {
    this.subscription.unsubscribe();

  }

  applyAll() {
    if (!this.ready) return;
    for (let model of this.models) {
      if (model.speed !== null) {
        this.cu.value?.setSpeed(model.id, model.speed);
      }
      if (model.brake !== null) {
        this.cu.value?.setBrake(model.id, model.brake);
      }
      if (model.fuel !== null && model.id < 4) {
        this.cu.value?.setFuel(model.id, model.fuel);
      }
    }
  }

  showMenu(event) {
    return this.popover.create({
      component: TuningMenu, 
      componentProps: {
        apply: () => this.applyAll()
      },
      event: event
    }).then(menu => {
      menu.present();
    });
  }

  update(type: string, event: any, id?: number) {
    const value = event.detail.value;
    if (!this.ready || !['speed', 'brake', 'fuel'].includes(type) || !Number.isInteger(value) || value < 0 || value > 15) return;
    if (id !== undefined && (!Number.isInteger(id) || id < 0 || id >= this.models.length)) return;
    for (let model of (id !== undefined ? [this.models[id]] : this.models)) {
      if (type != 'fuel' || model.id < 4) {
        this.logger.debug('Set', type, 'to', value, 'for', model.id);
        model[type] = value;
        // ionChange is emitted on release; send immediately so navigation cannot discard the command.
        if (type === 'speed') this.cu.value?.setSpeed(model.id, value);
        if (type === 'brake') this.cu.value?.setBrake(model.id, value);
        if (type === 'fuel') this.cu.value?.setFuel(model.id, value);
      }
    }
    const snapshot = this.models.map(model => ({...model}));
    this.saveQueue = this.saveQueue.then(async () => {
      const current = this.currentOptions;
      if (current) await this.settings.setOptions(Object.assign({}, current, {vehicleTuning: snapshot}));
      this.saveFailed = false;
    }).catch(error => {
      this.saveFailed = true;
      this.logger.error('Vehicle profile save failed:', error);
    });

    this.ref.detectChanges();
  }

  updateCU(type: string, event: any, id?: number) {
    let value = event.detail.value;
    switch (type) {
    case 'speed':
      value = this.fromCU.speed[event.detail.value];
      break;
    case 'brake':
      value = this.fromCU.brake[event.detail.value];
      break;
    case 'fuel':
      value = this.fromCU.fuel[event.detail.value];
      break;
    }
    this.update(type, {detail: {value: value}}, id);
  }
}
