import { Column, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity("gourmet_config")
export class GourmetConfig {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: "int", default: 80000 })
  price_per_kg: number;

  @UpdateDateColumn()
  updated_at: Date;
}
